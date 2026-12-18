//! The SQLite database owns the graph. Only known Markdown files can feed edits
//! back into it. Paths are generated here, never read from a project bundle.
use std::{
    collections::{HashMap, HashSet},
    fs::{self, File},
    io::{self, Read, Write},
    path::{Path, PathBuf},
    sync::MutexGuard,
};

use rusqlite::{OptionalExtension, params};
use serde::Serialize;
use sha2::{Digest, Sha256};
use uuid::Uuid;

use super::ProjectStore;
use crate::{
    attachments::{
        AttachmentNode, AttachmentRef, MAX_BYTES, sanitize_filename, text_attachment_bytes,
    },
    commands::AppState,
    graph::UpdateNodeInput,
};

#[derive(Debug, thiserror::Error)]
pub(crate) enum Error {
    #[error("Arbor couldn’t access its local database.")]
    Storage,
    #[error("Arbor couldn’t access this folder. Check its location and permissions.")]
    Folder,
    #[error("Choose a folder outside Arbor’s private app data.")]
    Private,
    #[error("Arbor skipped an unsafe path or an unrelated file.")]
    Unsafe,
    #[error("The file changed during sync. Try again.")]
    Changed,
    #[error(
        "The new node folder already contains a different or untracked file. Both paths were left untouched."
    )]
    MigrationConflict,
    #[error(
        "Arbor couldn’t import the edit. Check the file size, UTF-8 text and duplicate content."
    )]
    Invalid,
}

impl From<rusqlite::Error> for Error {
    fn from(_: rusqlite::Error) -> Self {
        Self::Storage
    }
}

impl From<io::Error> for Error {
    fn from(_: io::Error) -> Self {
        Self::Folder
    }
}

type Result<T> = std::result::Result<T, Error>;

#[derive(Serialize, Default, Debug)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub(crate) struct SyncReport {
    pub files: u32,
    pub imported: Vec<FolderEdit>,
    pub conflicts: Vec<String>,
    pub issues: Vec<String>,
}

#[derive(Serialize, Debug)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub(crate) struct FolderEdit {
    node_id: String,
    previous_id: Option<String>,
    material_id: Option<String>,
}

#[cfg(test)]
#[test]
fn ipc_contracts_match() {
    use ts_rs::TS;
    let config = ts_rs::Config::default();
    crate::ipc_contracts::check(
        "project-folder.gen.ts",
        &[],
        &[FolderEdit::decl(&config), SyncReport::decl(&config)],
    );
}

fn lock(state: &AppState) -> Result<MutexGuard<'_, ProjectStore>> {
    state.lock().map_err(|_| Error::Storage)
}

pub(crate) fn directory(state: &AppState) -> Result<Option<String>> {
    Ok(lock(state)?
        .0
        .query_row(
            "SELECT directory FROM project_folder WHERE id = 1",
            [],
            |row| row.get(0),
        )
        .optional()?)
}

pub(crate) fn choose(state: &AppState, selected: &Path, private: &Path) -> Result<()> {
    let root = selected.canonicalize()?;
    if root.starts_with(private.canonicalize()?) {
        return Err(Error::Private);
    }
    check_root(&root)?;
    tempfile::NamedTempFile::new_in(&root)?;
    lock(state)?.0.execute(
        "INSERT INTO project_folder(id, directory) VALUES(1, ?1)
         ON CONFLICT(id) DO UPDATE SET directory = excluded.directory",
        [root.to_str().ok_or(Error::Folder)?],
    )?;
    Ok(())
}

pub(crate) fn disconnect(state: &AppState) -> Result<()> {
    lock(state)?
        .0
        .execute("DELETE FROM project_folder WHERE id = 1", [])?;
    Ok(())
}

pub(crate) fn check_root(root: &Path) -> Result<()> {
    if !root.is_absolute() || !root.is_dir() || root.canonicalize()? != root {
        return Err(Error::Folder);
    }
    Ok(())
}

fn labeled_folder(parent: &Path, label: &str, id: &str) -> Result<PathBuf> {
    let id = Uuid::parse_str(id).map_err(|_| Error::Unsafe)?;
    let short: String = label.chars().take(48).collect();
    let name = sanitize_filename(short.trim_end_matches(['?', '.', ' ']));
    Ok(parent.join(format!("{name} [{}]", &id.simple().to_string()[..8])))
}

fn ensure_folder(path: &Path) -> Result<()> {
    match fs::create_dir(path) {
        Ok(()) => (),
        Err(e) if e.kind() == io::ErrorKind::AlreadyExists => (),
        Err(e) => return Err(e.into()),
    }
    if !path.symlink_metadata()?.file_type().is_dir() || path.canonicalize()? != path {
        return Err(Error::Unsafe);
    }
    Ok(())
}

fn unique_name(filename: &str, names: &mut HashSet<String>) -> String {
    let clean = sanitize_filename(filename);
    let (stem, ext) =
        clean
            .rsplit_once('.')
            .map_or((clean.as_str(), String::new()), |(stem, ext)| {
                (
                    stem,
                    format!(".{}", ext.chars().take(12).collect::<String>()),
                )
            });
    let stem: String = stem.chars().take(48).collect();
    let mut candidate = format!("{stem}{ext}");
    let mut n = 2;
    while !names.insert(candidate.to_lowercase()) {
        candidate = format!("{stem} ({n}){ext}");
        n += 1;
    }
    candidate
}

struct NodeFolder {
    project_id: String,
    title: String,
    node_id: String,
    question: String,
    notes: Option<String>,
}

struct Item {
    material_id: Option<String>,
    filename: String,
    source: String,
    hash: Vec<u8>,
    markdown: bool,
}

impl NodeFolder {
    fn items(&self, store: &ProjectStore) -> Result<Vec<Item>> {
        let mut stmt = store.0.prepare(
            "SELECT nm.material_id, nm.filename, nm.created_at, m.sha256, m.mime
             FROM node_materials nm JOIN materials m ON m.id = nm.material_id
             WHERE nm.node_id = ?1 ORDER BY nm.created_at, nm.material_id",
        )?;
        let mut items = stmt
            .query_map([&self.node_id], |row| {
                let filename: String = row.get(1)?;
                let created: String = row.get(2)?;
                let markdown = row.get::<_, String>(4)? == "text/plain"
                    && matches!(
                        filename.to_ascii_lowercase().rsplit('.').next(),
                        Some("md" | "markdown")
                    );
                Ok(Item {
                    material_id: Some(row.get(0)?),
                    filename,
                    source: format!("{}/{}/{}", self.project_id, self.node_id, created),
                    hash: row.get(3)?,
                    markdown,
                })
            })?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        if let Some(notes) = self.notes.as_deref().filter(|s| !s.is_empty()) {
            items.push(Item {
                material_id: None,
                filename: "Node notes.md".into(),
                source: format!("{}/{}/notes", self.project_id, self.node_id),
                hash: digest(notes.as_bytes()),
                markdown: true,
            });
        }
        Ok(items)
    }

    fn reference(&self, id: &str) -> AttachmentRef {
        AttachmentRef {
            node: AttachmentNode {
                project_id: self.project_id.clone(),
                node_id: self.node_id.clone(),
            },
            material_id: id.to_owned(),
        }
    }

    fn current(&self, store: &ProjectStore, item: &Item) -> Result<Vec<u8>> {
        let bytes = if let Some(id) = &item.material_id {
            store
                .attachment_bytes(&self.reference(id))
                .map_err(|_| Error::Changed)?
        } else {
            store
                .0
                .query_row(
                    "SELECT n.notes FROM nodes n JOIN project_nodes pn ON pn.node_id=n.id
                 WHERE n.id=?1 AND pn.project_id=?2",
                    params![self.node_id, self.project_id],
                    |r| r.get::<_, String>(0),
                )?
                .into_bytes()
        };
        if digest(&bytes) != item.hash {
            return Err(Error::Changed);
        }
        Ok(bytes)
    }

    fn import(&self, store: &mut ProjectStore, item: &Item, bytes: &[u8]) -> Result<FolderEdit> {
        // Re-check under the same lock as the write. An editor may have saved
        // since the metadata snapshot or another project may share this node.
        self.current(store, item)?;
        let content = std::str::from_utf8(bytes).map_err(|_| Error::Invalid)?;
        text_attachment_bytes(content).map_err(|_| Error::Invalid)?;
        let material_id = if let Some(id) = &item.material_id {
            let duplicate: bool = store.0.query_row(
                "SELECT EXISTS(SELECT 1 FROM node_materials nm JOIN materials m ON m.id=nm.material_id
                 WHERE nm.node_id=?1 AND m.sha256=?2 AND m.id<>?3)",
                 params![self.node_id, digest(bytes), id], |row| row.get(0))?;
            if duplicate {
                return Err(Error::Invalid);
            }
            let saved = store
                .update_attachment(&self.reference(id), content, None)
                .map_err(|_| Error::Invalid)?;
            Some(saved.id)
        } else {
            store
                .update_node(UpdateNodeInput {
                    node_id: self.node_id.clone(),
                    question: None,
                    notes: Some(content.to_owned()),
                })
                .map_err(|_| Error::Invalid)?;
            None
        };
        Ok(FolderEdit {
            node_id: self.node_id.clone(),
            previous_id: item.material_id.clone(),
            material_id,
        })
    }
}

fn digest(bytes: &[u8]) -> Vec<u8> {
    Sha256::digest(bytes).to_vec()
}

struct Baseline {
    source: String,
    moving_hash: Option<Vec<u8>>,
    hash: Vec<u8>,
}

fn snapshot(state: &AppState, root: &str) -> Result<(Vec<NodeFolder>, HashMap<String, Baseline>)> {
    let store = lock(state)?;
    let mut stmt = store.0.prepare(
        "SELECT p.id, p.title, n.id, n.question, n.notes FROM projects p
         JOIN project_nodes pn ON pn.project_id=p.id JOIN nodes n ON n.id=pn.node_id
         ORDER BY p.id, n.id",
    )?;
    let nodes = stmt
        .query_map([], |r| {
            Ok(NodeFolder {
                project_id: r.get(0)?,
                title: r.get(1)?,
                node_id: r.get(2)?,
                question: r.get(3)?,
                notes: r.get(4)?,
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    let mut stmt = store.0.prepare(
        "SELECT relative_path, source, sha256, moving_sha256 FROM folder_files WHERE directory=?1",
    )?;
    let files = stmt
        .query_map([root], |r| {
            Ok((
                r.get(0)?,
                Baseline {
                    source: r.get(1)?,
                    hash: r.get(2)?,
                    moving_hash: r.get(3)?,
                },
            ))
        })?
        .collect::<rusqlite::Result<HashMap<_, _>>>()?;
    Ok((nodes, files))
}

fn disk_file(path: &Path) -> Result<Option<Vec<u8>>> {
    match path.symlink_metadata() {
        Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(None),
        Err(e) => return Err(e.into()),
        Ok(meta) if !meta.file_type().is_file() => return Err(Error::Unsafe),
        Ok(meta) if meta.len() > MAX_BYTES as u64 => return Err(Error::Invalid),
        _ => (),
    }
    let mut bytes = Vec::new();
    File::open(path)?
        .take(MAX_BYTES as u64 + 1)
        .read_to_end(&mut bytes)?;
    if bytes.len() > MAX_BYTES {
        return Err(Error::Invalid);
    }
    Ok(Some(bytes))
}

fn write_file(path: &Path, bytes: &[u8], expected: Option<&[u8]>) -> Result<()> {
    let parent = path.parent().ok_or(Error::Unsafe)?;
    check_root(parent)?;
    let mut tmp = tempfile::NamedTempFile::new_in(parent)?;
    tmp.write_all(bytes)?;
    tmp.as_file().sync_all()?;
    if let Some(original) = expected {
        if disk_file(path)?.as_deref() != Some(original) {
            return Err(Error::Changed);
        }
        tmp.persist(path).map_err(|_| Error::Folder)?;
    } else {
        tmp.persist_noclobber(path).map_err(|_| Error::Unsafe)?;
    }
    Ok(())
}

struct Sync<'a> {
    state: &'a AppState,
    root: &'a str,
    editing_node: Option<&'a str>,
    known: HashMap<String, Baseline>,
    legacy: HashMap<String, Vec<String>>,
    report: SyncReport,
}

impl Sync<'_> {
    fn file(&mut self, node: &NodeFolder, item: &Item, path: &Path, relative: &str) -> Result<()> {
        let base = self.known.get(relative);
        let tracked = base.filter(|b| b.source == item.source);
        let unchanged = tracked.is_some_and(|b| b.hash == item.hash);
        // Binary attachments only travel out. Don't read large files on every scan.
        if unchanged && !item.markdown && path.symlink_metadata().is_ok_and(|meta| meta.is_file()) {
            return Ok(());
        }
        let disk = disk_file(path)?;
        if let Some(bytes) = disk.as_deref() {
            let hash = digest(bytes);
            if hash == item.hash {
                return self.record(relative, item, &hash);
            }
            // A differing file at an untracked path may belong to the user.
            let previous = base.ok_or(Error::Unsafe)?;
            if unchanged && item.markdown {
                // The next save will handle a conflict if the draft also changed.
                if self.editing_node == Some(&node.node_id) {
                    return Ok(());
                }
                let edit = node.import(&mut *lock(self.state)?, item, bytes)?;
                self.report.imported.push(edit);
                return self.record(relative, item, &hash);
            }
            if hash != previous.hash {
                let suffix = path.extension().and_then(|v| v.to_str()).unwrap_or("txt");
                let copy =
                    path.with_file_name(format!("External edit {}.{suffix}", Uuid::new_v4()));
                write_file(&copy, bytes, None)?;
                self.report.conflicts.push(relative.to_owned());
            }
        }

        let bytes = node.current(&*lock(self.state)?, item)?;
        write_file(path, &bytes, disk.as_deref())?;
        self.record(relative, item, &item.hash)
    }

    fn record(&self, relative: &str, item: &Item, hash: &[u8]) -> Result<()> {
        if self
            .known
            .get(relative)
            .is_some_and(|b| b.source == item.source && b.hash == hash)
        {
            return Ok(());
        }
        lock(self.state)?.0.execute(
            "INSERT INTO folder_files(directory, relative_path, source, sha256) VALUES(?1, ?2, ?3, ?4)
             ON CONFLICT(directory, relative_path) DO UPDATE SET source=excluded.source, sha256=excluded.sha256",
            params![self.root, relative, item.source, hash],
        )?;
        Ok(())
    }

    // Only touch a file if it was tracked for this exact attachment. Look
    // up its previous parent by source so editing a question cannot orphan it.
    fn migrate_file(
        &mut self,
        node: &NodeFolder,
        item: &Item,
        path: &Path,
        relative: &str,
    ) -> Result<()> {
        if self.known.contains_key(relative) {
            return Ok(());
        }
        let Some(paths) = self.legacy.get(&item.source) else {
            return Ok(());
        };
        let project = path.parent().and_then(Path::parent).ok_or(Error::Unsafe)?;
        let old = labeled_folder(project, &node.question, &node.node_id)?;
        let suffix = format!(" [{}]", &node.node_id[..8]);
        let filename = path.file_name().ok_or(Error::Unsafe)?;
        let current = old.join(filename);
        let mut candidates = paths.iter().filter(|name| {
            let candidate = Path::new(name);
            let Some(parent) = candidate.parent() else {
                return false;
            };
            candidate.file_name() == Some(filename)
                && parent
                    .file_name()
                    .is_some_and(|n| n.to_string_lossy().ends_with(&suffix))
                && parent
                    .parent()
                    .is_some_and(|dir| Path::new(self.root).join(dir) == project)
        });
        let Some(first) = candidates.next() else {
            return Ok(());
        };
        let previous = if candidates.next().is_some() {
            // Historical question renames may leave more than one tracked copy.
            paths
                .iter()
                .find(|name| Path::new(self.root).join(name) == current)
                .ok_or(Error::MigrationConflict)?
        } else {
            first
        };
        let from = Path::new(self.root).join(previous);
        let parent = from.parent().ok_or(Error::Unsafe)?;
        match fs::symlink_metadata(parent) {
            Ok(meta) if meta.is_dir() => check_root(parent)?,
            Ok(_) => return Err(Error::Unsafe),
            Err(e) if e.kind() == io::ErrorKind::NotFound => (),
            Err(e) => return Err(e.into()),
        }

        self.move_tracked_copy(previous, &from, path, relative)?;
        let baseline = self.known.remove(previous).ok_or(Error::Changed)?;
        self.known.insert(relative.to_owned(), baseline);
        // Non-empty directories, including unrelated user files, stay put.
        let _ = fs::remove_dir(parent);
        Ok(())
    }

    fn move_tracked_copy(
        &self,
        previous: &str,
        from: &Path,
        path: &Path,
        relative: &str,
    ) -> Result<()> {
        let source = disk_file(from)?;
        let target = disk_file(path)?;
        let baseline = self.known.get(previous).ok_or(Error::Changed)?;
        if let Some(bytes) = target.as_deref() {
            // Only resume a previous copy that we journaled before creation.
            if baseline.moving_hash.as_ref() != Some(&digest(bytes))
                || source.as_deref().is_some_and(|original| original != bytes)
            {
                return Err(Error::MigrationConflict);
            }
        } else if let Some(bytes) = source.as_deref() {
            lock(self.state)?.0.execute(
                "UPDATE folder_files SET moving_sha256=?1 WHERE directory=?2 AND relative_path=?3",
                params![digest(bytes), self.root, previous],
            )?;
            write_file(path, bytes, None)?;
        }
        if let Some(bytes) = source.as_deref() {
            check_root(from.parent().ok_or(Error::Unsafe)?)?;
            check_root(path.parent().ok_or(Error::Unsafe)?)?;
            if disk_file(from)?.as_deref() != Some(bytes)
                || disk_file(path)?.as_deref() != Some(bytes)
            {
                return Err(Error::Changed);
            }
            fs::remove_file(from)?;
        }
        // A single atomic update keeps the original hash for three-way sync.
        lock(self.state)?.0.execute(
            "UPDATE folder_files SET relative_path=?1, moving_sha256=NULL WHERE directory=?2 AND relative_path=?3",
            params![relative, self.root, previous],
        )?;
        Ok(())
    }

    fn folder(&mut self, node: &NodeFolder) -> Result<()> {
        let project = labeled_folder(Path::new(self.root), &node.title, &node.project_id)?;
        ensure_folder(&project)?;
        let id = Uuid::parse_str(&node.node_id).map_err(|_| Error::Unsafe)?;
        let folder = project.join(id.to_string());
        let first_sync = !folder.try_exists()?;
        ensure_folder(&folder)?;
        if first_sync {
            let old = labeled_folder(&project, &node.question, &node.node_id)?;
            if old.symlink_metadata().is_ok_and(|meta| meta.is_dir()) {
                // This only succeeds for empty legacy folders.
                let _ = fs::remove_dir(old);
            }
        }
        let mut names = HashSet::new();
        let items = node.items(&*lock(self.state)?)?;
        for item in items {
            let path = folder.join(unique_name(&item.filename, &mut names));
            let relative = path
                .strip_prefix(self.root)
                .map_err(|_| Error::Unsafe)?
                .to_str()
                .ok_or(Error::Unsafe)?;
            let result = self
                .migrate_file(node, &item, &path, relative)
                .and_then(|()| self.file(node, &item, &path, relative));
            match result {
                Ok(()) => self.report.files += 1,
                Err(e) => self.report.issues.push(format!("{relative} — {e}")),
            }
        }
        Ok(())
    }
}

pub(crate) fn sync(state: &AppState, editing_node: Option<&str>) -> Result<SyncReport> {
    let Some(root) = directory(state)? else {
        return Ok(SyncReport::default());
    };
    check_root(Path::new(&root))?;
    let (nodes, known) = snapshot(state, &root)?;
    let mut legacy: HashMap<String, Vec<String>> = HashMap::new();
    for (path, baseline) in &known {
        if Path::new(path)
            .parent()
            .and_then(Path::file_name)
            .is_some_and(|name| name.to_string_lossy().ends_with(']'))
        {
            legacy
                .entry(baseline.source.clone())
                .or_default()
                .push(path.clone());
        }
    }
    let mut sync = Sync {
        state,
        root: &root,
        editing_node,
        known,
        legacy,
        report: SyncReport::default(),
    };
    for node in nodes {
        if let Err(e) = sync.folder(&node) {
            sync.report.issues.push(format!("{} — {e}", node.question));
        }
    }
    Ok(sync.report)
}

#[cfg(test)]
mod tests;
