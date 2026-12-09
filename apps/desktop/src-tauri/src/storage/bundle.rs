use std::{
    collections::HashMap,
    io::{Seek, Write},
};

use rusqlite::{Connection, OptionalExtension, Transaction, TransactionBehavior, params};
use uuid::Uuid;

use super::{ProjectStore, delete_project_rows, load_layout_routes};
use crate::{
    graph::{Edge, EdgeType, NodePosition},
    learning::Assessment,
    project_bundle::{
        BundleAssessment, BundleAttachment, BundleError, BundleNode, BundleProject, Manifest,
        SetupPreview, StagedBundle, StagedMaterials, parse_hash, write_archive,
    },
    projects::{Project, RootNode},
};

pub(crate) enum ImportDestination<'a> {
    Original,
    Copy,
    Replace { expected_root: &'a str },
}

pub(crate) enum ImportOutcome {
    Imported(Project),
    Conflict { title: String, root_node_id: String },
}

impl From<rusqlite::Error> for BundleError {
    fn from(_: rusqlite::Error) -> Self {
        Self::Storage
    }
}

impl ProjectStore {
    pub(crate) fn export_bundle<W: Write + Seek>(
        &self,
        project_id: &str,
        writer: W,
    ) -> Result<(), BundleError> {
        let project_id = Uuid::parse_str(project_id)
            .map_err(|_| BundleError::NotFound)?
            .to_string();
        let snapshot = self.0.unchecked_transaction()?;
        let manifest = read_manifest(&snapshot, &project_id)?;
        write_archive(writer, &manifest, |hash| {
            snapshot
                .query_row(
                    "SELECT bytes FROM materials WHERE sha256 = ?1",
                    [hash.as_slice()],
                    |row| row.get(0),
                )
                .map_err(BundleError::from)
        })?;
        snapshot.commit()?;
        Ok(())
    }

    pub(crate) fn import_bundle(
        &mut self,
        bundle: &mut StagedBundle,
        destination: ImportDestination<'_>,
    ) -> Result<ImportOutcome, BundleError> {
        let transaction = self
            .0
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        let source_id = &bundle.manifest.project.id;
        let project_id = match destination {
            ImportDestination::Copy => Uuid::new_v4().to_string(),
            ImportDestination::Original => {
                if let Some((title, root_node_id)) = existing_project(&transaction, source_id)? {
                    return Ok(ImportOutcome::Conflict {
                        title,
                        root_node_id,
                    });
                }
                source_id.clone()
            }
            ImportDestination::Replace { expected_root } => {
                let matches = existing_project(&transaction, source_id)?
                    .is_some_and(|(_, root)| root == expected_root);
                if !matches || !delete_project_rows(&transaction, source_id)? {
                    return Err(BundleError::ProjectChanged);
                }
                source_id.clone()
            }
        };

        let project = restore_project(
            &transaction,
            &project_id,
            &bundle.manifest,
            &mut bundle.materials,
        )?;
        transaction.commit()?;
        Ok(ImportOutcome::Imported(project))
    }
}

fn existing_project(
    connection: &Connection,
    id: &str,
) -> Result<Option<(String, String)>, BundleError> {
    Ok(connection
        .query_row(
            "SELECT title, root_node_id FROM projects WHERE id = ?1",
            [id],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .optional()?)
}

fn read_manifest(connection: &Connection, id: &str) -> Result<Manifest, BundleError> {
    let project = connection
        .query_row(
            "SELECT p.id, p.title, p.goal, p.pinned, p.created_at, p.updated_at,
                p.root_node_id, COALESCE(c.node_id, p.root_node_id), p.setup_pending
         FROM projects p LEFT JOIN project_graph_centers c ON c.project_id = p.id
         WHERE p.id = ?1",
            [id],
            |row| {
                Ok(BundleProject {
                    id: row.get(0)?,
                    title: row.get(1)?,
                    goal: row.get(2)?,
                    pinned: row.get(3)?,
                    created_at: row.get(4)?,
                    updated_at: row.get(5)?,
                    root_node_id: row.get(6)?,
                    center_node_id: row.get(7)?,
                    setup_pending: row.get(8)?,
                })
            },
        )
        .optional()?
        .ok_or(BundleError::NotFound)?;

    let mut manifest = Manifest::new(project);
    manifest.nodes = connection
        .prepare(
            "SELECT n.id, pn.canvas_x, pn.canvas_y, n.question, n.notes, n.answer,
                n.answer_revision, n.mastery_level, n.mastery_revision, n.manual_mastery_level,
                n.study_guide_revealed, n.created_at, n.updated_at
         FROM project_nodes pn JOIN nodes n ON n.id = pn.node_id
         WHERE pn.project_id = ?1 ORDER BY n.rowid",
        )?
        .query_map([id], |row| {
            Ok(BundleNode {
                position: NodePosition {
                    node_id: row.get(0)?,
                    canvas_x: row.get(1)?,
                    canvas_y: row.get(2)?,
                },
                question: row.get(3)?,
                notes: row.get(4)?,
                answer: row.get(5)?,
                answer_revision: row.get(6)?,
                mastery_level: row.get(7)?,
                mastery_revision: row.get(8)?,
                manual_mastery_level: row.get(9)?,
                study_guide_revealed: row.get::<_, i64>(10)? != 0,
                created_at: row.get(11)?,
                updated_at: row.get(12)?,
            })
        })?
        .collect::<Result<_, _>>()?;

    manifest.edges = connection
        .prepare(
            "SELECT e.id, e.from_node_id, e.to_node_id, e.edge_type, e.created_at
         FROM project_edges pe JOIN edges e ON e.id = pe.edge_id
         WHERE pe.project_id = ?1 ORDER BY e.rowid",
        )?
        .query_map([id], |row| {
            Ok(Edge {
                id: row.get(0)?,
                from_node_id: row.get(1)?,
                to_node_id: row.get(2)?,
                edge_type: match row.get::<_, String>(3)?.as_str() {
                    "prerequisite" => EdgeType::Prerequisite,
                    "related" => EdgeType::Related,
                    _ => return Err(rusqlite::Error::InvalidQuery),
                },
                created_at: row.get(4)?,
            })
        })?
        .collect::<Result<_, _>>()?;
    manifest.layout_routes =
        load_layout_routes(connection, id).map_err(|_| BundleError::Storage)?;

    // Assessment reads break timestamp ties by rowid, so restore in original insertion order.
    manifest.assessments = connection
        .prepare(
            "SELECT a.node_id, a.id, a.answer_revision, a.model, a.rubric_version, a.feedback_json,
                a.accepted_level, a.answer_text, a.created_at
         FROM project_nodes pn JOIN assessments a ON a.node_id = pn.node_id
         WHERE pn.project_id = ?1 ORDER BY a.rowid",
        )?
        .query_map([id], |row| {
            let feedback_json: String = row.get(5)?;
            let feedback = serde_json::from_str(&feedback_json).map_err(|error| {
                rusqlite::Error::FromSqlConversionFailure(
                    5,
                    rusqlite::types::Type::Text,
                    Box::new(error),
                )
            })?;
            Ok(BundleAssessment {
                node_id: row.get(0)?,
                assessment: Assessment {
                    id: row.get(1)?,
                    answer_revision: row.get(2)?,
                    model: row.get(3)?,
                    rubric_version: row.get(4)?,
                    feedback,
                    accepted_level: row.get(6)?,
                    answer_text: row.get(7)?,
                    created_at: row.get(8)?,
                },
            })
        })?
        .collect::<Result<_, _>>()?;

    manifest.attachments = connection
        .prepare(
            "SELECT nm.node_id, lower(hex(m.sha256)), m.mime, nm.filename, nm.created_at
         FROM project_nodes pn
         JOIN node_materials nm ON nm.node_id = pn.node_id
         JOIN materials m ON m.id = nm.material_id
         WHERE pn.project_id = ?1 ORDER BY nm.node_id, nm.created_at, nm.material_id",
        )?
        .query_map([id], |row| {
            Ok(BundleAttachment {
                node_id: row.get(0)?,
                sha256: row.get(1)?,
                mime: row.get(2)?,
                filename: row.get(3)?,
                created_at: row.get(4)?,
            })
        })?
        .collect::<Result<_, _>>()?;

    if manifest.project.setup_pending {
        manifest.setup_questions = connection.prepare(
            "SELECT node_id FROM project_setup_questions WHERE project_id = ?1 ORDER BY position",
        )?.query_map([id], |row| row.get(0))?.collect::<Result<_, _>>()?;
        if manifest.setup_questions.is_empty() {
            let row: Option<(String, String, String)> = connection.query_row(
                "SELECT g.model, g.created_at, g.suggestions_json
                 FROM graph_proposals g JOIN projects p ON p.id = g.project_id
                 WHERE p.id = ?1 AND g.for_setup = 1 AND g.accepted_count IS NULL
                       AND g.target_node_id = p.root_node_id AND g.base_revision = p.graph_revision",
                [id],
                |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
            ).optional()?;
            if let Some((model, created_at, json)) = row {
                manifest.setup_preview = Some(SetupPreview {
                    model,
                    created_at,
                    suggestions: serde_json::from_str(&json).map_err(|_| BundleError::Storage)?,
                });
            }
        }
    }
    Ok(manifest)
}

fn restore_project(
    transaction: &Transaction<'_>,
    project_id: &str,
    manifest: &Manifest,
    materials: &mut StagedMaterials,
) -> Result<Project, BundleError> {
    let source = &manifest.project;
    let node_ids: HashMap<_, _> = manifest
        .nodes
        .iter()
        .map(|node| (node.position.node_id.as_str(), Uuid::new_v4().to_string()))
        .collect();
    let root_id = &node_ids[source.root_node_id.as_str()];
    let updated_at: String =
        transaction.query_row("SELECT strftime('%Y-%m-%dT%H:%M:%fZ', 'now')", [], |row| {
            row.get(0)
        })?;

    transaction.execute(
        "INSERT INTO projects (id, title, goal, root_node_id, created_at, updated_at, setup_pending, pinned)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
        params![project_id, source.title, source.goal, root_id, source.created_at, updated_at,
                source.setup_pending, source.pinned],
    )?;
    let mut root_question = None;
    let mut insert_node = transaction.prepare(
        "INSERT INTO nodes (id, question, notes, answer, answer_revision, mastery_level,
                            mastery_revision, manual_mastery_level, study_guide_revealed,
                            created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)",
    )?;
    let mut insert_membership = transaction.prepare(
        "INSERT INTO project_nodes (project_id, node_id, canvas_x, canvas_y) VALUES (?1, ?2, ?3, ?4)",
    )?;
    for node in &manifest.nodes {
        let position = &node.position;
        let id = &node_ids[position.node_id.as_str()];
        insert_node.execute(params![
            id,
            node.question,
            node.notes,
            node.answer,
            node.answer_revision,
            node.mastery_level,
            node.mastery_revision,
            node.manual_mastery_level,
            node.study_guide_revealed as i64,
            node.created_at,
            node.updated_at,
        ])?;
        insert_membership.execute(params![
            project_id,
            id,
            position.canvas_x,
            position.canvas_y
        ])?;
        if id == root_id {
            root_question = Some(node.question.clone());
        }
    }

    let mut edge_ids = HashMap::new();
    let mut insert_edge = transaction.prepare(
        "INSERT INTO edges (id, from_node_id, to_node_id, edge_type, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5)",
    )?;
    let mut insert_edge_membership =
        transaction.prepare("INSERT INTO project_edges (project_id, edge_id) VALUES (?1, ?2)")?;
    for edge in &manifest.edges {
        let id = Uuid::new_v4().to_string();
        insert_edge.execute(params![
            id,
            node_ids[edge.from_node_id.as_str()],
            node_ids[edge.to_node_id.as_str()],
            edge.edge_type.as_str(),
            edge.created_at,
        ])?;
        insert_edge_membership.execute(params![project_id, id])?;
        edge_ids.insert(edge.id.as_str(), id);
    }

    transaction.execute(
        "INSERT INTO project_graph_centers (project_id, node_id) VALUES (?1, ?2)",
        params![project_id, node_ids[source.center_node_id.as_str()]],
    )?;
    if !manifest.layout_routes.is_empty() {
        let mut routes = manifest.layout_routes.clone();
        for route in &mut routes {
            route.edge_id = edge_ids[route.edge_id.as_str()].clone();
        }
        let routes_json = serde_json::to_string(&routes).map_err(|_| BundleError::Storage)?;
        transaction.execute(
            "INSERT INTO project_layout_routes (project_id, routes_json) VALUES (?1, ?2)",
            params![project_id, routes_json],
        )?;
    }

    restore_learning(transaction, manifest, &node_ids)?;
    restore_attachments(transaction, manifest, materials, &node_ids)?;
    restore_setup(transaction, project_id, root_id, manifest, &node_ids)?;

    Ok(Project {
        id: project_id.to_owned(),
        title: source.title.clone(),
        goal: source.goal.clone(),
        pinned: source.pinned,
        created_at: source.created_at.clone(),
        updated_at,
        setup_pending: source.setup_pending,
        root: RootNode {
            id: root_id.clone(),
            question: root_question.ok_or(BundleError::InvalidBundle)?,
        },
    })
}

fn restore_learning(
    transaction: &Transaction<'_>,
    manifest: &Manifest,
    node_ids: &HashMap<&str, String>,
) -> Result<(), BundleError> {
    let mut insert = transaction.prepare(
        "INSERT INTO assessments (id, node_id, answer_revision, model, rubric_version, feedback_json,
                                  accepted_level, answer_text, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
    )?;
    for record in &manifest.assessments {
        let assessment = &record.assessment;
        let feedback =
            serde_json::to_string(&assessment.feedback).map_err(|_| BundleError::Storage)?;
        insert.execute(params![
            Uuid::new_v4().to_string(),
            node_ids[record.node_id.as_str()],
            assessment.answer_revision,
            assessment.model,
            assessment.rubric_version,
            feedback,
            assessment.accepted_level,
            assessment.answer_text,
            assessment.created_at,
        ])?;
    }
    Ok(())
}

fn restore_attachments(
    transaction: &Transaction<'_>,
    manifest: &Manifest,
    materials: &mut StagedMaterials,
    node_ids: &HashMap<&str, String>,
) -> Result<(), BundleError> {
    let mut material_ids = HashMap::new();
    let mut find_material = transaction.prepare("SELECT id FROM materials WHERE sha256 = ?1")?;
    let mut insert_material = transaction
        .prepare("INSERT INTO materials (id, sha256, mime, bytes) VALUES (?1, ?2, ?3, ?4)")?;
    let mut insert_link = transaction.prepare(
        "INSERT INTO node_materials (node_id, material_id, filename, created_at) VALUES (?1, ?2, ?3, ?4)",
    )?;
    for attachment in &manifest.attachments {
        let hash = attachment.sha256.as_str();
        let id = match material_ids.entry(hash) {
            std::collections::hash_map::Entry::Occupied(entry) => entry.into_mut(),
            std::collections::hash_map::Entry::Vacant(entry) => {
                let digest = parse_hash(hash)?;
                let existing = find_material
                    .query_row([digest.as_slice()], |row| row.get(0))
                    .optional()?;
                let id = match existing {
                    Some(id) => id,
                    None => {
                        let id = Uuid::new_v4().to_string();
                        let bytes = materials.read(hash)?;
                        insert_material.execute(params![
                            id,
                            digest.as_slice(),
                            attachment.mime,
                            bytes
                        ])?;
                        id
                    }
                };
                entry.insert(id)
            }
        };
        insert_link.execute(params![
            node_ids[attachment.node_id.as_str()],
            id.as_str(),
            attachment.filename,
            attachment.created_at,
        ])?;
    }
    Ok(())
}

fn restore_setup(
    transaction: &Transaction<'_>,
    project_id: &str,
    root_id: &str,
    manifest: &Manifest,
    node_ids: &HashMap<&str, String>,
) -> Result<(), BundleError> {
    let mut insert_question = transaction.prepare(
        "INSERT INTO project_setup_questions (project_id, node_id, position) VALUES (?1, ?2, ?3)",
    )?;
    for (position, question) in manifest.setup_questions.iter().enumerate() {
        insert_question.execute(params![
            project_id,
            node_ids[question.as_str()],
            position as i64
        ])?;
    }
    if let Some(preview) = &manifest.setup_preview {
        let mut suggestions = preview.suggestions.clone();
        for suggestion in &mut suggestions {
            suggestion.id = Uuid::new_v4().to_string();
            for candidate in &mut suggestion.candidates {
                candidate.node_id = node_ids[candidate.node_id.as_str()].clone();
            }
        }
        let json = serde_json::to_string(&suggestions).map_err(|_| BundleError::Storage)?;
        transaction.execute(
            "INSERT INTO graph_proposals (
                id, project_id, target_node_id, base_revision, model, suggestions_json, created_at, for_setup
             ) SELECT ?1, id, ?2, graph_revision, ?3, ?4, ?5, 1 FROM projects WHERE id = ?6",
            params![Uuid::new_v4().to_string(), root_id, preview.model, json, preview.created_at, project_id],
        )?;
    }
    Ok(())
}

#[cfg(test)]
mod tests;
