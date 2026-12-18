use std::{
    fs::{self, File},
    io::{Read, Write},
    path::Path,
};

use serde::{Deserialize, Serialize};
#[cfg(test)]
use ts_rs::TS;

pub(crate) const MAX_BYTES: usize = 10 * 1024 * 1024;
pub(crate) const EXTENSIONS: &[&str] = &[
    "txt", "md", "markdown", "png", "jpeg", "jpg", "webp", "gif", "pdf",
];

#[derive(Clone, Debug, Deserialize)]
#[cfg_attr(test, derive(TS))]
#[serde(rename_all = "camelCase")]
pub(crate) struct AttachmentNode {
    pub project_id: String,
    pub node_id: String,
}

#[derive(Clone, Debug, Deserialize)]
#[cfg_attr(test, derive(TS))]
#[serde(rename_all = "camelCase")]
pub(crate) struct AttachmentRef {
    pub node: AttachmentNode,
    pub material_id: String,
}

#[derive(Debug, Deserialize)]
#[cfg_attr(test, derive(TS))]
#[serde(rename_all = "camelCase")]
pub(crate) struct UpdateAttachmentInput {
    pub item: AttachmentRef,
    pub content: String,
    pub filename: Option<String>,
}

#[derive(Debug, PartialEq, Eq, Serialize)]
#[cfg_attr(test, derive(TS))]
#[serde(rename_all = "camelCase")]
pub(crate) struct ProjectMaterial {
    pub node_id: String,
    pub file: Attachment,
}

#[derive(Debug, PartialEq, Eq, Serialize)]
#[cfg_attr(test, derive(TS))]
#[serde(rename_all = "camelCase")]
pub(crate) struct Attachment {
    pub id: String,
    pub filename: String,
    pub mime: String,
    pub size: u32,
    pub created_at: String,
    pub study_guide: bool,
}

#[derive(Debug, PartialEq, Eq, Serialize)]
#[cfg_attr(test, derive(TS))]
#[serde(rename_all = "camelCase")]
pub(crate) enum AttachmentError {
    NodeNotFound,
    NotFound,
    AlreadyAttached,
    GuideExists,
    Unsupported,
    TooLarge,
    Read,
    Write,
    Storage,
}

pub(crate) struct ImportFile {
    pub filename: String,
    pub mime: &'static str,
    pub bytes: Vec<u8>,
}

pub(crate) fn sanitize_filename(name: &str) -> String {
    let filename: String = name
        .chars()
        .map(|character| match character {
            c if c.is_control() => '_',
            '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|' => '_',
            c => c,
        })
        .take(120)
        .collect();
    let filename = filename.trim_matches([' ', '.']);
    if filename.is_empty() {
        "attachment".to_owned()
    } else {
        filename.to_owned()
    }
}

pub(crate) fn text_attachment_bytes(content: &str) -> Result<Vec<u8>, AttachmentError> {
    let bytes = content.as_bytes();
    if bytes.is_empty() || bytes.contains(&0) {
        return Err(AttachmentError::Unsupported);
    }
    if bytes.len() > MAX_BYTES {
        return Err(AttachmentError::TooLarge);
    }
    Ok(bytes.to_vec())
}

impl ImportFile {
    pub(crate) fn read(path: &Path) -> Result<Self, AttachmentError> {
        if !fs::metadata(path).is_ok_and(|metadata| metadata.is_file()) {
            return Err(AttachmentError::Read);
        }
        let file = File::open(path).map_err(|_| AttachmentError::Read)?;
        let mut bytes = Vec::new();
        file.take((MAX_BYTES + 1) as u64)
            .read_to_end(&mut bytes)
            .map_err(|_| AttachmentError::Read)?;
        Self::validate(path, bytes)
    }

    pub(crate) fn markdown_note(filename: String, content: &str) -> Result<Self, AttachmentError> {
        Ok(Self {
            filename: sanitize_filename(&filename),
            mime: "text/plain",
            bytes: text_attachment_bytes(content)?,
        })
    }

    pub(crate) fn validate(path: &Path, bytes: Vec<u8>) -> Result<Self, AttachmentError> {
        if bytes.len() > MAX_BYTES {
            return Err(AttachmentError::TooLarge);
        }
        let extension = path
            .extension()
            .and_then(|extension| extension.to_str())
            .unwrap_or_default()
            .to_ascii_lowercase();
        let mime = match infer::get(&bytes).map(|kind| kind.mime_type()) {
            Some(
                mime
                @ ("image/png" | "image/jpeg" | "image/webp" | "image/gif" | "application/pdf"),
            ) => mime,
            _ if matches!(extension.as_str(), "txt" | "md" | "markdown")
                && !bytes.is_empty()
                && !bytes.contains(&0)
                && std::str::from_utf8(&bytes).is_ok() =>
            {
                "text/plain"
            }
            _ => return Err(AttachmentError::Unsupported),
        };
        let name = path
            .file_name()
            .ok_or(AttachmentError::Read)?
            .to_string_lossy();

        Ok(Self {
            filename: sanitize_filename(&name),
            mime,
            bytes,
        })
    }
}

pub(crate) fn save_copy(path: &Path, bytes: &[u8]) -> Result<(), AttachmentError> {
    let folder = path.parent().ok_or(AttachmentError::Write)?;
    let mut temporary =
        tempfile::NamedTempFile::new_in(folder).map_err(|_| AttachmentError::Write)?;
    temporary
        .write_all(bytes)
        .map_err(|_| AttachmentError::Write)?;
    temporary
        .as_file()
        .sync_all()
        .map_err(|_| AttachmentError::Write)?;
    temporary
        .persist(path)
        .map_err(|_| AttachmentError::Write)?;
    Ok(())
}

#[cfg(test)]
#[test]
fn ipc_contracts_match() {
    let config = ts_rs::Config::default();
    crate::ipc_contracts::check(
        "attachments.gen.ts",
        &[],
        &[
            AttachmentNode::decl(&config),
            AttachmentRef::decl(&config),
            UpdateAttachmentInput::decl(&config),
            Attachment::decl(&config),
            ProjectMaterial::decl(&config),
            AttachmentError::decl(&config),
        ],
    );
}

#[cfg(test)]
#[test]
fn import_checks_content_size_and_filename() {
    assert_eq!(
        ImportFile::validate(Path::new("image.png"), b"<svg/>".to_vec()).err(),
        Some(AttachmentError::Unsupported),
    );
    assert_eq!(
        ImportFile::validate(Path::new("notes.txt"), vec![0xff]).err(),
        Some(AttachmentError::Unsupported),
    );
    assert_eq!(
        ImportFile::validate(Path::new("oversized.txt"), vec![b'x'; MAX_BYTES + 1]).err(),
        Some(AttachmentError::TooLarge),
    );
    let markdown =
        ImportFile::validate(Path::new("folder/notes:name.md"), b"# Local".to_vec()).unwrap();
    assert_eq!(markdown.filename, "notes_name.md");
    assert_eq!(markdown.mime, "text/plain");
    let pdf = ImportFile::validate(Path::new("file.pdf"), b"%PDF-1.7\n".to_vec()).unwrap();
    assert_eq!(pdf.mime, "application/pdf");
}
