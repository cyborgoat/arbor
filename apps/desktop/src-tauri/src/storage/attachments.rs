use rusqlite::{Connection, OptionalExtension, TransactionBehavior, params};
use sha2::{Digest, Sha256};
use time::{OffsetDateTime, format_description::well_known::Rfc3339};
use uuid::Uuid;

use super::ProjectStore;
use crate::attachments::{Attachment, AttachmentError, AttachmentNode, AttachmentRef, ImportFile};

impl From<rusqlite::Error> for AttachmentError {
    fn from(_: rusqlite::Error) -> Self {
        Self::Storage
    }
}

fn read_attachment(row: &rusqlite::Row<'_>) -> rusqlite::Result<Attachment> {
    Ok(Attachment {
        id: row.get(0)?,
        filename: row.get(1)?,
        mime: row.get(2)?,
        size: row.get(3)?,
        created_at: row.get(4)?,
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
        let mut statement = self.0.prepare(
            "SELECT m.id, nm.filename, m.mime, length(m.bytes), nm.created_at
             FROM node_materials nm JOIN materials m ON m.id = nm.material_id
             WHERE nm.node_id = ?1 ORDER BY nm.created_at, m.id",
        )?;
        Ok(statement
            .query_map([&node.node_id], read_attachment)?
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
            "SELECT m.id, nm.filename, m.mime, length(m.bytes), nm.created_at
             FROM node_materials nm JOIN materials m ON m.id = nm.material_id
             WHERE nm.node_id = ?1 AND m.id = ?2",
            params![node.node_id, id],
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
