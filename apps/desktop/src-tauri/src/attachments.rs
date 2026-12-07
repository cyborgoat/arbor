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

#[derive(Debug, Deserialize)]
#[cfg_attr(test, derive(TS))]
#[serde(rename_all = "camelCase")]
pub(crate) struct AttachmentNode {
    pub project_id: String,
    pub node_id: String,
}

#[derive(Debug, Deserialize)]
#[cfg_attr(test, derive(TS))]
#[serde(rename_all = "camelCase")]
pub(crate) struct AttachmentRef {
    pub node: AttachmentNode,
    pub material_id: String,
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
}

#[derive(Debug, PartialEq, Eq, Serialize)]
#[cfg_attr(test, derive(TS))]
#[serde(rename_all = "camelCase")]
pub(crate) enum AttachmentError {
    NodeNotFound,
    NotFound,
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

        Ok(Self {
            filename: if filename.is_empty() {
                "attachment"
            } else {
                filename
            }
            .to_owned(),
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
    use std::{env, path::Path};
    use ts_rs::Config;

    let config = Config::default();
    let mut generated = String::from("// Generated from Rust IPC types. See AGENTS.md.\n");
    for declaration in [
        AttachmentNode::decl(&config),
        AttachmentRef::decl(&config),
        Attachment::decl(&config),
        AttachmentError::decl(&config),
    ] {
        generated.push_str(&format!("\nexport {declaration}\n"));
    }
    let path = Path::new(env!("CARGO_MANIFEST_DIR")).join("../src/lib/attachments.gen.ts");
    if env::var_os("ARBOR_UPDATE_CONTRACTS").is_some() {
        fs::write(path, generated).unwrap();
    } else {
        assert_eq!(fs::read_to_string(path).unwrap(), generated);
    }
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
