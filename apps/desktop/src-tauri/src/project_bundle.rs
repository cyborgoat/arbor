use std::{
    collections::{BTreeMap, HashMap, HashSet},
    fs::File,
    io::{Read, Seek, SeekFrom, Write},
    path::Path,
};

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use time::{OffsetDateTime, UtcOffset, format_description::well_known::Rfc3339};
use uuid::Uuid;
use zip::{
    CompressionMethod, ZipArchive, ZipWriter, unstable::read::ZipIterable, write::SimpleFileOptions,
};

use crate::{
    attachments::{MAX_BYTES, sanitize_filename},
    graph::{Edge, EdgeType, LayoutRoute, NodePosition},
    learning::{Assessment, MAX_ANSWER_LENGTH},
    projects::{CreateProjectInput, Project},
    proposals::{GraphSuggestion, MAX_SUGGESTIONS, normalize_question, valid_question},
};

#[cfg(test)]
use ts_rs::TS;

const FORMAT: &str = "arbor-project";
const VERSION: u32 = 1;
const MANIFEST_ENTRY: &str = "project.json";
const MAX_MANIFEST_BYTES: usize = 32 * 1024 * 1024;
const MAX_BUNDLE_BYTES: u64 = 1024 * 1024 * 1024;
const MAX_ENTRIES: usize = 10_000;

#[derive(Debug, PartialEq, Eq, Serialize)]
#[cfg_attr(test, derive(TS))]
#[serde(rename_all = "camelCase")]
pub(crate) enum BundleError {
    NotFound,
    InvalidBundle,
    UnsupportedVersion,
    TooLarge,
    Read,
    Write,
    Storage,
    Busy,
    ImportExpired,
    ProjectChanged,
}

#[derive(Serialize)]
#[cfg_attr(test, derive(TS))]
#[serde(
    tag = "status",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub(crate) enum BundleImportResult {
    Imported {
        project: Project,
    },
    Conflict {
        token: String,
        existing_title: String,
    },
}

#[derive(Deserialize)]
#[cfg_attr(test, derive(TS))]
#[serde(rename_all = "camelCase")]
pub(crate) enum BundleImportChoice {
    KeepBoth,
    Replace,
    Cancel,
}

#[derive(Deserialize)]
struct Header {
    format: String,
    version: u32,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct Manifest {
    format: String,
    version: u32,
    pub project: BundleProject,
    pub nodes: Vec<BundleNode>,
    pub edges: Vec<Edge>,
    pub layout_routes: Vec<LayoutRoute>,
    pub assessments: Vec<BundleAssessment>,
    pub attachments: Vec<BundleAttachment>,
    pub setup_questions: Vec<String>,
    pub setup_preview: Option<SetupPreview>,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct BundleProject {
    pub id: String,
    pub title: String,
    pub goal: Option<String>,
    pub pinned: bool,
    pub created_at: String,
    pub updated_at: String,
    pub root_node_id: String,
    pub center_node_id: String,
    pub setup_pending: bool,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct BundleNode {
    pub position: NodePosition,
    pub question: String,
    pub notes: Option<String>,
    pub answer: String,
    pub answer_revision: i64,
    pub mastery_level: u8,
    pub mastery_revision: Option<i64>,
    pub manual_mastery_level: Option<u8>,
    #[serde(default)]
    pub study_guide_revealed: bool,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct BundleAssessment {
    pub node_id: String,
    pub assessment: Assessment,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct BundleAttachment {
    pub node_id: String,
    pub sha256: String,
    pub mime: String,
    pub filename: String,
    pub created_at: String,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct SetupPreview {
    pub model: String,
    pub created_at: String,
    pub suggestions: Vec<GraphSuggestion>,
}

impl Manifest {
    pub fn new(project: BundleProject) -> Self {
        Self {
            format: FORMAT.to_owned(),
            version: VERSION,
            project,
            nodes: Vec::new(),
            edges: Vec::new(),
            layout_routes: Vec::new(),
            assessments: Vec::new(),
            attachments: Vec::new(),
            setup_questions: Vec::new(),
            setup_preview: None,
        }
    }

    fn validate(&self) -> Result<(), BundleError> {
        let project = &self.project;
        let input = CreateProjectInput {
            title: project.title.clone(),
            goal: project.goal.clone(),
        };
        input.validate().map_err(|_| BundleError::InvalidBundle)?;
        if !valid_id(&project.id)
            || !valid_timestamp(&project.created_at)
            || !valid_timestamp(&project.updated_at)
        {
            return Err(BundleError::InvalidBundle);
        }

        let mut nodes = HashMap::new();
        for node in &self.nodes {
            let position = &node.position;
            if !valid_id(&position.node_id)
                || nodes.insert(position.node_id.as_str(), node).is_some()
                || !position.canvas_x.is_finite()
                || !position.canvas_y.is_finite()
                || node.question.trim().is_empty()
                || node.question.chars().count() > 500
                || node
                    .notes
                    .as_ref()
                    .is_some_and(|notes| notes.chars().count() > 50_000)
                || node.answer.chars().count() > MAX_ANSWER_LENGTH
                || !valid_revision(node.answer_revision)
                || node.mastery_level > 4
                || node.manual_mastery_level.is_some_and(|level| level > 4)
                || node.mastery_revision.is_some_and(|revision| {
                    !valid_revision(revision) || revision > node.answer_revision
                })
                || !valid_timestamp(&node.created_at)
                || !valid_timestamp(&node.updated_at)
            {
                return Err(BundleError::InvalidBundle);
            }
        }
        if !nodes.contains_key(project.root_node_id.as_str())
            || !nodes.contains_key(project.center_node_id.as_str())
        {
            return Err(BundleError::InvalidBundle);
        }

        self.validate_graph(&nodes)?;
        self.validate_setup(&nodes)?;

        let mut assessment_ids = HashSet::new();
        for record in &self.assessments {
            let assessment = &record.assessment;
            let Some(node) = nodes.get(record.node_id.as_str()) else {
                return Err(BundleError::InvalidBundle);
            };
            let feedback = &assessment.feedback;
            let rubric = &feedback.rubric;
            if !valid_id(&assessment.id)
                || !assessment_ids.insert(assessment.id.as_str())
                || !valid_revision(assessment.answer_revision)
                || assessment.answer_revision > node.answer_revision
                || assessment.accepted_level > 4
                || feedback.proposed_level > 4
                || [
                    rubric.correctness,
                    rubric.completeness,
                    rubric.reasoning,
                    rubric.application,
                    rubric.misconceptions,
                ]
                .into_iter()
                .any(|score| score > 3)
                || assessment.answer_text.chars().count() > MAX_ANSWER_LENGTH
                || !valid_timestamp(&assessment.created_at)
            {
                return Err(BundleError::InvalidBundle);
            }
        }

        let mut attachment_links = HashSet::new();
        for attachment in &self.attachments {
            if !nodes.contains_key(attachment.node_id.as_str())
                || !attachment_links.insert((&attachment.node_id, &attachment.sha256))
                || sanitize_filename(&attachment.filename) != attachment.filename
                || !valid_timestamp(&attachment.created_at)
            {
                return Err(BundleError::InvalidBundle);
            }
        }
        Ok(())
    }

    fn validate_graph(&self, nodes: &HashMap<&str, &BundleNode>) -> Result<(), BundleError> {
        let mut edge_ids = HashMap::new();
        let mut edge_pairs = HashSet::new();
        let mut dependents: HashMap<_, Vec<_>> = HashMap::new();
        let mut incoming: HashMap<_, usize> = nodes.keys().map(|&id| (id, 0)).collect();
        for edge in &self.edges {
            let from = edge.from_node_id.as_str();
            let to = edge.to_node_id.as_str();
            if !valid_id(&edge.id)
                || edge_ids.insert(edge.id.as_str(), edge.edge_type).is_some()
                || from == to
                || !nodes.contains_key(from)
                || !nodes.contains_key(to)
                || !edge_pairs.insert((from, to, edge.edge_type.as_str()))
                || !valid_timestamp(&edge.created_at)
            {
                return Err(BundleError::InvalidBundle);
            }
            if edge.edge_type == EdgeType::Prerequisite {
                dependents.entry(from).or_default().push(to);
                *incoming.get_mut(to).ok_or(BundleError::InvalidBundle)? += 1;
            }
        }

        let mut ready: Vec<_> = incoming
            .iter()
            .filter_map(|(&id, &count)| (count == 0).then_some(id))
            .collect();
        let mut visited = 0;
        while let Some(id) = ready.pop() {
            visited += 1;
            for next in dependents.get(id).into_iter().flatten() {
                let count = incoming.get_mut(next).ok_or(BundleError::InvalidBundle)?;
                *count -= 1;
                if *count == 0 {
                    ready.push(next);
                }
            }
        }
        if visited != nodes.len() {
            return Err(BundleError::InvalidBundle);
        }

        let mut route_ids = HashSet::new();
        for route in &self.layout_routes {
            if edge_ids.get(route.edge_id.as_str()) != Some(&EdgeType::Prerequisite)
                || !route_ids.insert(route.edge_id.as_str())
                || route.points.len() < 2
                || route
                    .points
                    .iter()
                    .any(|point| !point.x.is_finite() || !point.y.is_finite())
            {
                return Err(BundleError::InvalidBundle);
            }
        }
        Ok(())
    }

    fn validate_setup(&self, nodes: &HashMap<&str, &BundleNode>) -> Result<(), BundleError> {
        let questions = &self.setup_questions;
        let preview = self.setup_preview.as_ref();
        if (!self.project.setup_pending && (!questions.is_empty() || preview.is_some()))
            || questions.len() > MAX_SUGGESTIONS
            || (!questions.is_empty() && preview.is_some())
        {
            return Err(BundleError::InvalidBundle);
        }
        let mut question_ids = HashSet::new();
        for id in questions {
            if id == &self.project.root_node_id
                || !nodes.contains_key(id.as_str())
                || !question_ids.insert(id)
            {
                return Err(BundleError::InvalidBundle);
            }
        }
        if let Some(preview) = preview {
            let mut suggestions = HashSet::new();
            let mut normalized = HashSet::new();
            if !valid_timestamp(&preview.created_at)
                || !(1..=MAX_SUGGESTIONS).contains(&preview.suggestions.len())
            {
                return Err(BundleError::InvalidBundle);
            }
            for suggestion in &preview.suggestions {
                if !valid_id(&suggestion.id)
                    || !suggestions.insert(&suggestion.id)
                    || !valid_question(&suggestion.question)
                    || !normalized.insert(normalize_question(&suggestion.question))
                    || suggestion.rationale.is_empty()
                    || suggestion.rationale.chars().count() > 300
                    || suggestion.rationale.chars().any(char::is_control)
                    || suggestion.candidates.iter().any(|candidate| {
                        nodes
                            .get(candidate.node_id.as_str())
                            .is_none_or(|node| node.question != candidate.question)
                    })
                {
                    return Err(BundleError::InvalidBundle);
                }
            }
        }
        Ok(())
    }

    fn materials(&self) -> Result<BTreeMap<&str, &str>, BundleError> {
        let mut materials = BTreeMap::new();
        for attachment in &self.attachments {
            parse_hash(&attachment.sha256)?;
            attachment_extension(&attachment.mime)?;
            if materials
                .insert(attachment.sha256.as_str(), attachment.mime.as_str())
                .is_some_and(|previous| previous != attachment.mime)
            {
                return Err(BundleError::InvalidBundle);
            }
        }
        if materials.len() >= MAX_ENTRIES {
            return Err(BundleError::TooLarge);
        }
        Ok(materials)
    }
}

fn valid_id(id: &str) -> bool {
    Uuid::parse_str(id).is_ok_and(|value| value.hyphenated().to_string() == id)
}

fn valid_timestamp(value: &str) -> bool {
    OffsetDateTime::parse(value, &Rfc3339).is_ok_and(|date| date.offset() == UtcOffset::UTC)
}

fn valid_revision(value: i64) -> bool {
    // IPC transports revisions as JavaScript numbers.
    (0..9_007_199_254_740_991).contains(&value)
}

pub(crate) fn parse_hash(value: &str) -> Result<[u8; 32], BundleError> {
    if value.len() != 64
        || !value
            .bytes()
            .all(|byte| byte.is_ascii_digit() || (b'a'..=b'f').contains(&byte))
    {
        return Err(BundleError::InvalidBundle);
    }
    let mut hash = [0; 32];
    for (index, byte) in hash.iter_mut().enumerate() {
        *byte = u8::from_str_radix(&value[index * 2..index * 2 + 2], 16)
            .map_err(|_| BundleError::InvalidBundle)?;
    }
    Ok(hash)
}

fn attachment_extension(mime: &str) -> Result<&'static str, BundleError> {
    match mime {
        "text/plain" => Ok("txt"),
        "image/png" => Ok("png"),
        "image/jpeg" => Ok("jpg"),
        "image/webp" => Ok("webp"),
        "image/gif" => Ok("gif"),
        "application/pdf" => Ok("pdf"),
        _ => Err(BundleError::InvalidBundle),
    }
}

fn validate_attachment(bytes: &[u8], sha256: &str, mime: &str) -> Result<(), BundleError> {
    if bytes.len() > MAX_BYTES {
        return Err(BundleError::TooLarge);
    }
    let valid_content = if mime == "text/plain" {
        !bytes.contains(&0) && std::str::from_utf8(bytes).is_ok()
    } else {
        infer::get(bytes).is_some_and(|kind| kind.mime_type() == mime)
    };
    if bytes.is_empty() || !valid_content || Sha256::digest(bytes).as_slice() != parse_hash(sha256)?
    {
        return Err(BundleError::InvalidBundle);
    }
    Ok(())
}

pub(crate) fn write_archive<W: Write + Seek>(
    writer: W,
    manifest: &Manifest,
    mut read_attachment: impl FnMut(&[u8; 32]) -> Result<Vec<u8>, BundleError>,
) -> Result<(), BundleError> {
    manifest.validate()?;
    let materials = manifest.materials()?;
    let json = serde_json::to_vec_pretty(manifest).map_err(|_| BundleError::Write)?;
    if json.len() > MAX_MANIFEST_BYTES {
        return Err(BundleError::TooLarge);
    }

    let mut archive = ZipWriter::new(writer);
    let options = SimpleFileOptions::default().compression_method(CompressionMethod::Stored);
    archive
        .start_file(MANIFEST_ENTRY, options)
        .map_err(|_| BundleError::Write)?;
    archive.write_all(&json).map_err(|_| BundleError::Write)?;
    let mut expanded_bytes = json.len() as u64;
    for (hash, mime) in materials {
        let bytes = read_attachment(&parse_hash(hash)?)?;
        validate_attachment(&bytes, hash, mime)?;
        expanded_bytes += bytes.len() as u64;
        if expanded_bytes > MAX_BUNDLE_BYTES {
            return Err(BundleError::TooLarge);
        }
        let extension = attachment_extension(mime)?;
        archive
            .start_file(format!("attachments/{hash}.{extension}"), options)
            .map_err(|_| BundleError::Write)?;
        archive.write_all(&bytes).map_err(|_| BundleError::Write)?;
    }
    let mut writer = archive.finish().map_err(|_| BundleError::Write)?;
    if writer
        .seek(SeekFrom::End(0))
        .map_err(|_| BundleError::Write)?
        > MAX_BUNDLE_BYTES
    {
        return Err(BundleError::TooLarge);
    }
    Ok(())
}

struct StagedMaterial {
    offset: u64,
    size: usize,
}

pub(crate) struct StagedBundle {
    pub manifest: Manifest,
    pub materials: StagedMaterials,
}

pub(crate) struct StagedMaterials {
    scratch: File,
    entries: BTreeMap<String, StagedMaterial>,
}

impl StagedBundle {
    pub fn open(path: &Path) -> Result<Self, BundleError> {
        if !path.metadata().is_ok_and(|metadata| metadata.is_file()) {
            return Err(BundleError::Read);
        }
        let mut source = File::open(path).map_err(|_| BundleError::Read)?;
        let metadata = source.metadata().map_err(|_| BundleError::Read)?;
        if !metadata.is_file() {
            return Err(BundleError::Read);
        }
        if metadata.len() > MAX_BUNDLE_BYTES {
            return Err(BundleError::TooLarge);
        }
        // Check the declared entry count before ZipArchive builds its index.
        let entries = ZipIterable::try_new(&mut source, Default::default())
            .map_err(|_| BundleError::InvalidBundle)?
            .len();
        if entries > MAX_ENTRIES {
            return Err(BundleError::TooLarge);
        }
        let mut archive = ZipArchive::new(source).map_err(|_| BundleError::InvalidBundle)?;
        if archive.len() > MAX_ENTRIES {
            return Err(BundleError::TooLarge);
        }
        archive
            .validate_header_consistency()
            .map_err(|_| BundleError::InvalidBundle)?;

        let json = read_entry(&mut archive, MANIFEST_ENTRY, MAX_MANIFEST_BYTES)?;
        let header: Header =
            serde_json::from_slice(&json).map_err(|_| BundleError::InvalidBundle)?;
        if header.format != FORMAT {
            return Err(BundleError::InvalidBundle);
        }
        if header.version != VERSION {
            return Err(BundleError::UnsupportedVersion);
        }
        let manifest: Manifest =
            serde_json::from_slice(&json).map_err(|_| BundleError::InvalidBundle)?;
        manifest.validate()?;
        let expected = manifest.materials()?;
        if archive.len() != 1 + expected.len() {
            return Err(BundleError::InvalidBundle);
        }

        let mut expanded_bytes = json.len() as u64;
        let mut scratch = tempfile::tempfile().map_err(|_| BundleError::Storage)?;
        let mut materials = BTreeMap::new();
        for (hash, mime) in expected {
            let extension = attachment_extension(mime)?;
            let entry = format!("attachments/{hash}.{extension}");
            let bytes = read_entry(&mut archive, &entry, MAX_BYTES)?;
            expanded_bytes += bytes.len() as u64;
            if expanded_bytes > MAX_BUNDLE_BYTES {
                return Err(BundleError::TooLarge);
            }
            validate_attachment(&bytes, hash, mime)?;
            let offset = scratch
                .stream_position()
                .map_err(|_| BundleError::Storage)?;
            scratch
                .write_all(&bytes)
                .map_err(|_| BundleError::Storage)?;
            materials.insert(
                hash.to_owned(),
                StagedMaterial {
                    offset,
                    size: bytes.len(),
                },
            );
        }

        Ok(Self {
            manifest,
            materials: StagedMaterials {
                scratch,
                entries: materials,
            },
        })
    }
}

impl StagedMaterials {
    pub fn read(&mut self, hash: &str) -> Result<Vec<u8>, BundleError> {
        let material = self.entries.get(hash).ok_or(BundleError::InvalidBundle)?;
        let mut bytes = vec![0; material.size];
        self.scratch
            .seek(SeekFrom::Start(material.offset))
            .map_err(|_| BundleError::Storage)?;
        self.scratch
            .read_exact(&mut bytes)
            .map_err(|_| BundleError::Storage)?;
        Ok(bytes)
    }
}

fn read_entry<R: Read + Seek>(
    archive: &mut ZipArchive<R>,
    name: &str,
    limit: usize,
) -> Result<Vec<u8>, BundleError> {
    let index = archive
        .index_for_name_raw(name.as_bytes())
        .ok_or(BundleError::InvalidBundle)?;
    let mut entry = archive
        .by_index(index)
        .map_err(|_| BundleError::InvalidBundle)?;
    if !entry.is_file()
        || entry
            .unix_mode()
            .is_some_and(|mode| !matches!(mode & 0o170000, 0 | 0o100000))
        || !matches!(
            entry.compression(),
            CompressionMethod::Stored | CompressionMethod::Deflated
        )
    {
        return Err(BundleError::InvalidBundle);
    }
    let size = entry.size();
    if size > limit as u64 {
        return Err(BundleError::TooLarge);
    }
    let mut bytes = Vec::with_capacity(size as usize);
    (&mut entry)
        .take(limit as u64 + 1)
        .read_to_end(&mut bytes)
        .map_err(|_| BundleError::InvalidBundle)?;
    if bytes.len() > limit {
        return Err(BundleError::TooLarge);
    }
    if bytes.len() as u64 != size {
        return Err(BundleError::InvalidBundle);
    }
    Ok(bytes)
}

#[cfg(test)]
#[test]
fn ipc_contracts_match() {
    let config = ts_rs::Config::default();
    crate::ipc_contracts::check(
        "project-bundles.gen.ts",
        &["import type { Project } from \"./projects.gen\";"],
        &[
            BundleError::decl(&config),
            BundleImportResult::decl(&config),
            BundleImportChoice::decl(&config),
        ],
    );
}
