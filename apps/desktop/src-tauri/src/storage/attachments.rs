use std::path::Path;

use rusqlite::{Connection, OptionalExtension, TransactionBehavior, params};
use sha2::{Digest, Sha256};
use time::{OffsetDateTime, format_description::well_known::Rfc3339};
use uuid::Uuid;

use super::ProjectStore;
use crate::attachments::{
    Attachment, AttachmentError, AttachmentNode, AttachmentRef, ImportFile, sanitize_filename,
    text_attachment_bytes,
};
use crate::study_guides::{
    STUDY_GUIDE_MARKER, StudyGuideAttachment, StudyGuideContext, StudyGuideError,
    study_guide_filename,
};

impl From<rusqlite::Error> for AttachmentError {
    fn from(_: rusqlite::Error) -> Self {
        Self::Storage
    }
}

const ATTACHMENT_SELECT: &str = "SELECT m.id, nm.filename, m.mime, length(m.bytes), nm.created_at,
             CASE WHEN instr(CAST(m.bytes AS TEXT), ?1) > 0 THEN 1 ELSE 0 END";

fn read_attachment(row: &rusqlite::Row<'_>) -> rusqlite::Result<Attachment> {
    Ok(Attachment {
        id: row.get(0)?,
        filename: row.get(1)?,
        mime: row.get(2)?,
        size: row.get(3)?,
        created_at: row.get(4)?,
        study_guide: row.get::<_, i64>(5)? != 0,
    })
}

fn require_membership(
    connection: &Connection,
    node: &AttachmentNode,
) -> Result<(), AttachmentError> {
    let exists = connection.query_row(
        "SELECT EXISTS(SELECT 1 FROM project_nodes WHERE project_id = ?1 AND node_id = ?2)",
        params![node.project_id, node.node_id],
        |row| row.get::<_, bool>(0),
    )?;
    if exists {
        Ok(())
    } else {
        Err(AttachmentError::NodeNotFound)
    }
}

impl ProjectStore {
    pub(crate) fn require_attachment_node(
        &self,
        node: &AttachmentNode,
    ) -> Result<(), AttachmentError> {
        require_membership(&self.0, node)
    }

    pub(crate) fn list_attachments(
        &self,
        node: &AttachmentNode,
    ) -> Result<Vec<Attachment>, AttachmentError> {
        require_membership(&self.0, node)?;
        let mut statement = self.0.prepare(&format!(
            "{ATTACHMENT_SELECT}
             FROM node_materials nm JOIN materials m ON m.id = nm.material_id
             WHERE nm.node_id = ?2 ORDER BY nm.created_at, m.id"
        ))?;
        Ok(statement
            .query_map(params![STUDY_GUIDE_MARKER, node.node_id], read_attachment)?
            .collect::<Result<_, _>>()?)
    }

    pub(crate) fn add_attachment(
        &mut self,
        node: &AttachmentNode,
        file: ImportFile,
    ) -> Result<Attachment, AttachmentError> {
        let hash = Sha256::digest(&file.bytes);
        let now = OffsetDateTime::now_utc()
            .format(&Rfc3339)
            .map_err(|_| AttachmentError::Storage)?;
        let transaction = self
            .0
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        require_membership(&transaction, node)?;
        transaction.execute(
            "INSERT INTO materials (id, sha256, mime, bytes) VALUES (?1, ?2, ?3, ?4)
             ON CONFLICT(sha256) DO NOTHING",
            params![
                Uuid::new_v4().to_string(),
                hash.as_slice(),
                file.mime,
                file.bytes
            ],
        )?;
        let id: String = transaction.query_row(
            "SELECT id FROM materials WHERE sha256 = ?1",
            [hash.as_slice()],
            |row| row.get(0),
        )?;
        transaction.execute(
            "INSERT INTO node_materials (node_id, material_id, filename, created_at)
             VALUES (?1, ?2, ?3, ?4) ON CONFLICT(node_id, material_id) DO NOTHING",
            params![node.node_id, id, file.filename, now],
        )?;
        let attachment = transaction.query_row(
            &format!(
                "{ATTACHMENT_SELECT}
                 FROM node_materials nm JOIN materials m ON m.id = nm.material_id
                 WHERE nm.node_id = ?2 AND m.id = ?3"
            ),
            params![STUDY_GUIDE_MARKER, node.node_id, id],
            read_attachment,
        )?;
        transaction.commit()?;
        Ok(attachment)
    }

    pub(crate) fn attachment_bytes(
        &self,
        item: &AttachmentRef,
    ) -> Result<Vec<u8>, AttachmentError> {
        require_membership(&self.0, &item.node)?;
        self.0
            .query_row(
                "SELECT m.bytes FROM node_materials nm JOIN materials m ON m.id = nm.material_id
                 WHERE nm.node_id = ?1 AND m.id = ?2",
                params![item.node.node_id, item.material_id],
                |row| row.get(0),
            )
            .optional()?
            .ok_or(AttachmentError::NotFound)
    }

    pub(crate) fn attachment_filename(
        &self,
        item: &AttachmentRef,
    ) -> Result<String, AttachmentError> {
        require_membership(&self.0, &item.node)?;
        self.0
            .query_row(
                "SELECT filename FROM node_materials WHERE node_id = ?1 AND material_id = ?2",
                params![item.node.node_id, item.material_id],
                |row| row.get(0),
            )
            .optional()?
            .ok_or(AttachmentError::NotFound)
    }

    pub(crate) fn remove_attachment(
        &mut self,
        item: &AttachmentRef,
    ) -> Result<(), AttachmentError> {
        let transaction = self
            .0
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        require_membership(&transaction, &item.node)?;
        transaction.execute(
            "DELETE FROM node_materials WHERE node_id = ?1 AND material_id = ?2",
            params![item.node.node_id, item.material_id],
        )?;
        transaction.commit()?;
        Ok(())
    }

    pub(crate) fn create_markdown_note(
        &mut self,
        node: &AttachmentNode,
    ) -> Result<Attachment, AttachmentError> {
        let note_id = Uuid::new_v4().to_string();
        // HTML comments keep empty notes uniquely hashed without breaking MDXEditor's
        // rich-text parser (unlike markdown reference definitions).
        let content = format!("# Note\n\n<!-- arbor-note:{note_id} -->\n");
        let filenames = self.list_attachments(node)?;
        let filename = next_note_filename(
            filenames
                .iter()
                .map(|attachment| attachment.filename.as_str()),
        );
        self.add_attachment(node, ImportFile::markdown_note(filename, &content)?)
    }

    pub(crate) fn study_guide_context(
        &self,
        project_id: &str,
        node_id: &str,
    ) -> Result<StudyGuideContext, StudyGuideError> {
        let node = AttachmentNode {
            project_id: project_id.to_owned(),
            node_id: node_id.to_owned(),
        };
        require_membership(&self.0, &node).map_err(|_| StudyGuideError::NodeNotFound)?;
        let (question, goal): (String, Option<String>) = self
            .0
            .query_row(
                "SELECT n.question, p.goal
                 FROM nodes n
                 JOIN project_nodes pn ON pn.node_id = n.id
                 JOIN projects p ON p.id = pn.project_id
                 WHERE pn.project_id = ?1 AND n.id = ?2",
                params![project_id, node_id],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .optional()?
            .ok_or(StudyGuideError::NodeNotFound)?;
        Ok(StudyGuideContext {
            project_id: project_id.to_owned(),
            node_id: node_id.to_owned(),
            question,
            goal,
        })
    }

    pub(crate) fn upsert_study_guide(
        &mut self,
        node: &AttachmentNode,
        title: &str,
        markdown: &str,
    ) -> Result<StudyGuideAttachment, StudyGuideError> {
        let existing = self.list_attachments(node)?;
        if let Some(current) = existing.iter().find(|attachment| attachment.study_guide) {
            let filename = study_guide_filename(
                title,
                existing
                    .iter()
                    .map(|attachment| attachment.filename.as_str()),
                Some(&current.filename),
            )?;
            let updated = self.update_attachment(
                &AttachmentRef {
                    node: node.clone(),
                    material_id: current.id.clone(),
                },
                markdown,
                Some(&filename),
            )?;
            return Ok(StudyGuideAttachment {
                id: updated.id,
                filename: updated.filename,
            });
        }
        let filename = study_guide_filename(
            title,
            existing
                .iter()
                .map(|attachment| attachment.filename.as_str()),
            None,
        )?;
        let created = self.add_attachment(node, ImportFile::markdown_note(filename, markdown)?)?;
        Ok(StudyGuideAttachment {
            id: created.id,
            filename: created.filename,
        })
    }

    pub(crate) fn update_attachment(
        &mut self,
        item: &AttachmentRef,
        content: &str,
        filename: Option<&str>,
    ) -> Result<Attachment, AttachmentError> {
        let bytes = text_attachment_bytes(content)?;
        let hash = Sha256::digest(&bytes);
        let next_filename = filename.map(sanitize_filename).filter(|name| {
            let extension = Path::new(name)
                .extension()
                .and_then(|extension| extension.to_str())
                .unwrap_or_default()
                .to_ascii_lowercase();
            matches!(extension.as_str(), "txt" | "md" | "markdown")
        });
        if filename.is_some() && next_filename.is_none() {
            return Err(AttachmentError::Unsupported);
        }

        let transaction = self
            .0
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        require_membership(&transaction, &item.node)?;
        let current = transaction
            .query_row(
                "SELECT nm.filename, nm.created_at, m.mime, m.sha256
                 FROM node_materials nm JOIN materials m ON m.id = nm.material_id
                 WHERE nm.node_id = ?1 AND m.id = ?2",
                params![item.node.node_id, item.material_id],
                |row| {
                    Ok((
                        row.get::<_, String>(0)?,
                        row.get::<_, String>(1)?,
                        row.get::<_, String>(2)?,
                        row.get::<_, Vec<u8>>(3)?,
                    ))
                },
            )
            .optional()?
            .ok_or(AttachmentError::NotFound)?;
        let (current_filename, created_at, mime, current_hash) = current;
        if mime != "text/plain" {
            return Err(AttachmentError::Unsupported);
        }

        let filename = next_filename.unwrap_or(current_filename);
        if current_hash.as_slice() == hash.as_slice() {
            transaction.execute(
                "UPDATE node_materials SET filename = ?1
                 WHERE node_id = ?2 AND material_id = ?3",
                params![filename, item.node.node_id, item.material_id],
            )?;
            let attachment = transaction.query_row(
                &format!(
                    "{ATTACHMENT_SELECT}
                     FROM node_materials nm JOIN materials m ON m.id = nm.material_id
                     WHERE nm.node_id = ?2 AND m.id = ?3"
                ),
                params![STUDY_GUIDE_MARKER, item.node.node_id, item.material_id],
                read_attachment,
            )?;
            transaction.commit()?;
            return Ok(attachment);
        }

        let link_count: i64 = transaction.query_row(
            "SELECT COUNT(*) FROM node_materials WHERE material_id = ?1",
            [&item.material_id],
            |row| row.get(0),
        )?;

        let material_id = if link_count <= 1 {
            let existing: Option<String> = transaction
                .query_row(
                    "SELECT id FROM materials WHERE sha256 = ?1",
                    [hash.as_slice()],
                    |row| row.get(0),
                )
                .optional()?;
            if let Some(existing_id) = existing {
                if existing_id != item.material_id {
                    transaction.execute(
                        "DELETE FROM node_materials WHERE node_id = ?1 AND material_id = ?2",
                        params![item.node.node_id, item.material_id],
                    )?;
                    transaction.execute(
                        "INSERT INTO node_materials (node_id, material_id, filename, created_at)
                         VALUES (?1, ?2, ?3, ?4)
                         ON CONFLICT(node_id, material_id) DO UPDATE SET filename = excluded.filename",
                        params![item.node.node_id, existing_id, filename, created_at],
                    )?;
                    existing_id
                } else {
                    transaction.execute(
                        "UPDATE node_materials SET filename = ?1
                         WHERE node_id = ?2 AND material_id = ?3",
                        params![filename, item.node.node_id, item.material_id],
                    )?;
                    item.material_id.clone()
                }
            } else {
                transaction.execute(
                    "UPDATE materials SET sha256 = ?1, mime = ?2, bytes = ?3 WHERE id = ?4",
                    params![hash.as_slice(), "text/plain", bytes, item.material_id],
                )?;
                transaction.execute(
                    "UPDATE node_materials SET filename = ?1
                     WHERE node_id = ?2 AND material_id = ?3",
                    params![filename, item.node.node_id, item.material_id],
                )?;
                item.material_id.clone()
            }
        } else {
            transaction.execute(
                "INSERT INTO materials (id, sha256, mime, bytes) VALUES (?1, ?2, ?3, ?4)
                 ON CONFLICT(sha256) DO NOTHING",
                params![
                    Uuid::new_v4().to_string(),
                    hash.as_slice(),
                    "text/plain",
                    bytes
                ],
            )?;
            let material_id: String = transaction.query_row(
                "SELECT id FROM materials WHERE sha256 = ?1",
                [hash.as_slice()],
                |row| row.get(0),
            )?;
            transaction.execute(
                "DELETE FROM node_materials WHERE node_id = ?1 AND material_id = ?2",
                params![item.node.node_id, item.material_id],
            )?;
            transaction.execute(
                "INSERT INTO node_materials (node_id, material_id, filename, created_at)
                 VALUES (?1, ?2, ?3, ?4)
                 ON CONFLICT(node_id, material_id) DO UPDATE SET filename = excluded.filename",
                params![item.node.node_id, material_id, filename, created_at],
            )?;
            material_id
        };

        let attachment = transaction.query_row(
            &format!(
                "{ATTACHMENT_SELECT}
                 FROM node_materials nm JOIN materials m ON m.id = nm.material_id
                 WHERE nm.node_id = ?2 AND m.id = ?3"
            ),
            params![STUDY_GUIDE_MARKER, item.node.node_id, material_id],
            read_attachment,
        )?;
        transaction.commit()?;
        Ok(attachment)
    }
}

fn next_note_filename<'a>(existing: impl IntoIterator<Item = &'a str>) -> String {
    let taken: std::collections::HashSet<_> = existing.into_iter().collect();
    if !taken.contains("Note.md") {
        return "Note.md".to_owned();
    }
    let mut index = 2_u32;
    loop {
        let candidate = format!("Note {index}.md");
        if !taken.contains(candidate.as_str()) {
            return candidate;
        }
        index += 1;
    }
}

#[cfg(test)]
#[test]
fn attachments_survive_reopening_and_remove_only_unlinked_bytes() {
    use crate::projects::CreateProjectInput;
    use std::path::Path;

    let directory = tempfile::tempdir().unwrap();
    let database = directory.path().join("arbor.sqlite3");
    let mut store = ProjectStore::open(&database).unwrap();
    let mut create_node = |title: &str| {
        let project = store
            .create(
                CreateProjectInput {
                    title: title.into(),
                    goal: None,
                },
                false,
            )
            .unwrap();
        AttachmentNode {
            project_id: project.id,
            node_id: project.root.id,
        }
    };
    let first = create_node("First project");
    let second = create_node("Second project");
    let mismatched = AttachmentNode {
        project_id: first.project_id.clone(),
        node_id: second.node_id.clone(),
    };
    let file =
        |name: &str| ImportFile::validate(Path::new(name), b"Same content".to_vec()).unwrap();
    assert_eq!(
        store.add_attachment(&mismatched, file("wrong.txt")),
        Err(AttachmentError::NodeNotFound)
    );

    let original = store.add_attachment(&first, file("notes.txt")).unwrap();
    assert_eq!(
        store.add_attachment(&first, file("duplicate.txt")).unwrap(),
        original
    );
    let shared = store.add_attachment(&second, file("reading.md")).unwrap();
    assert_eq!(shared.id, original.id);
    assert_eq!(shared.filename, "reading.md");
    drop(store);

    let mut store = ProjectStore::open(&database).unwrap();
    assert_eq!(store.list_attachments(&first).unwrap(), vec![original]);
    let invalid_ref = AttachmentRef {
        node: mismatched,
        material_id: shared.id.clone(),
    };
    assert_eq!(
        store.attachment_bytes(&invalid_ref),
        Err(AttachmentError::NodeNotFound)
    );
    let first_ref = AttachmentRef {
        node: first,
        material_id: shared.id.clone(),
    };
    let second_ref = AttachmentRef {
        node: second,
        material_id: shared.id,
    };
    store.remove_attachment(&first_ref).unwrap();
    assert_eq!(
        store.attachment_bytes(&first_ref),
        Err(AttachmentError::NotFound)
    );
    assert_eq!(
        store.attachment_bytes(&second_ref).unwrap(),
        b"Same content"
    );
    store.remove_attachment(&second_ref).unwrap();
    let count: u32 = store
        .0
        .query_row("SELECT COUNT(*) FROM materials", [], |row| row.get(0))
        .unwrap();
    assert_eq!(count, 0);
}

#[cfg(test)]
#[test]
fn markdown_notes_create_and_copy_on_write() {
    use crate::projects::CreateProjectInput;
    use std::path::Path;

    let directory = tempfile::tempdir().unwrap();
    let database = directory.path().join("arbor.sqlite3");
    let mut store = ProjectStore::open(&database).unwrap();
    let project = store
        .create(
            CreateProjectInput {
                title: "Notes".into(),
                goal: None,
            },
            false,
        )
        .unwrap();
    let node = AttachmentNode {
        project_id: project.id.clone(),
        node_id: project.root.id.clone(),
    };
    let other = store
        .create(
            CreateProjectInput {
                title: "Shared".into(),
                goal: None,
            },
            false,
        )
        .unwrap();
    let other_node = AttachmentNode {
        project_id: other.id,
        node_id: other.root.id,
    };

    let first = store.create_markdown_note(&node).unwrap();
    assert_eq!(first.filename, "Note.md");
    let second = store.create_markdown_note(&node).unwrap();
    assert_eq!(second.filename, "Note 2.md");
    assert_ne!(first.id, second.id);

    let shared = store
        .add_attachment(
            &node,
            ImportFile::validate(Path::new("shared.md"), b"shared body".to_vec()).unwrap(),
        )
        .unwrap();
    let linked = store
        .add_attachment(
            &other_node,
            ImportFile::validate(Path::new("shared.md"), b"shared body".to_vec()).unwrap(),
        )
        .unwrap();
    assert_eq!(shared.id, linked.id);

    let exclusive = store
        .update_attachment(
            &AttachmentRef {
                node: node.clone(),
                material_id: first.id.clone(),
            },
            "# Edited note\n\nBody\n",
            Some("Renamed.md"),
        )
        .unwrap();
    assert_eq!(exclusive.id, first.id);
    assert_eq!(exclusive.filename, "Renamed.md");
    assert_eq!(
        store
            .attachment_bytes(&AttachmentRef {
                node: node.clone(),
                material_id: first.id.clone(),
            })
            .unwrap(),
        b"# Edited note\n\nBody\n"
    );

    let updated = store
        .update_attachment(
            &AttachmentRef {
                node: node.clone(),
                material_id: shared.id.clone(),
            },
            "edited body",
            Some("shared-renamed.md"),
        )
        .unwrap();
    assert_eq!(updated.filename, "shared-renamed.md");
    assert_ne!(updated.id, shared.id);
    assert_eq!(
        store
            .attachment_bytes(&AttachmentRef {
                node: other_node.clone(),
                material_id: linked.id.clone(),
            })
            .unwrap(),
        b"shared body"
    );
    assert_eq!(
        store
            .attachment_bytes(&AttachmentRef {
                node: node.clone(),
                material_id: updated.id.clone(),
            })
            .unwrap(),
        b"edited body"
    );

    let renamed = store
        .update_attachment(
            &AttachmentRef {
                node,
                material_id: updated.id.clone(),
            },
            "edited body",
            Some("final.md"),
        )
        .unwrap();
    assert_eq!(renamed.filename, "final.md");
    assert_eq!(renamed.id, updated.id);

    assert_eq!(
        store.update_attachment(
            &AttachmentRef {
                node: other_node,
                material_id: linked.id,
            },
            "",
            None,
        ),
        Err(AttachmentError::Unsupported)
    );
}
