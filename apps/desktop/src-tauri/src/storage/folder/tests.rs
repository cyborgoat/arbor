use super::*;
use crate::{attachments::ImportFile, projects::CreateProjectInput};
use std::sync::Mutex;

struct Workspace {
    _temp: tempfile::TempDir,
    db: PathBuf,
    root: PathBuf,
    state: AppState,
    node: AttachmentNode,
}

impl Workspace {
    fn new() -> Self {
        let temp = tempfile::tempdir().unwrap();
        let root = temp.path().canonicalize().unwrap().join("Library");
        let private = temp.path().join("Private");
        fs::create_dir(&root).unwrap();
        fs::create_dir(&private).unwrap();
        let db = private.join("arbor.sqlite3");
        let mut store = ProjectStore::open(&db).unwrap();
        let project = store
            .create(
                CreateProjectInput {
                    title: "Why / how?".into(),
                    goal: None,
                },
                false,
            )
            .unwrap();
        let node = AttachmentNode {
            node_id: project.root.id,
            project_id: project.id,
        };
        let state = Mutex::new(store);
        assert!(directory(&state).unwrap().is_none());
        assert!(matches!(
            choose(&state, &private, &private),
            Err(Error::Private)
        ));
        choose(&state, &root, &private).unwrap();
        Self {
            _temp: temp,
            db,
            root,
            state,
            node,
        }
    }

    fn add(&self, name: &str, bytes: &[u8]) -> AttachmentRef {
        let file = ImportFile::validate(Path::new(name), bytes.to_vec()).unwrap();
        let material_id = lock(&self.state)
            .unwrap()
            .add_attachment(&self.node, file)
            .unwrap()
            .id;
        AttachmentRef {
            node: self.node.clone(),
            material_id,
        }
    }

    fn sync(&self) -> SyncReport {
        let result = sync(&self.state, None).unwrap();
        assert!(result.issues.is_empty(), "{:?}", result.issues);
        result
    }

    fn folder(&self) -> PathBuf {
        let child = |path: &Path| fs::read_dir(path).unwrap().next().unwrap().unwrap().path();
        child(&child(&self.root))
    }
}

#[test]
fn exports_and_imports_after_restart_without_loading_unrelated_files() {
    let mut w = Workspace::new();
    let item = w.add("Document.md", b"Initial");
    w.add("Document.md", b"Second");
    w.add("source.txt", b"not markdown");
    lock(&w.state)
        .unwrap()
        .update_node(UpdateNodeInput {
            node_id: w.node.node_id.clone(),
            question: None,
            notes: Some("Notes".into()),
        })
        .unwrap();
    assert_eq!(w.sync().files, 4);
    let folder = w.folder();
    let path = folder.join("Document.md");
    assert_eq!(fs::read(&path).unwrap(), b"Initial");
    assert_eq!(fs::read(folder.join("Document (2).md")).unwrap(), b"Second");
    fs::write(&path, "# External").unwrap();
    fs::write(folder.join("Node notes.md"), "Revised").unwrap();
    fs::write(folder.join("source.txt"), "External text").unwrap();
    fs::write(folder.join("Unrelated.md"), "Private").unwrap();
    w.state = Mutex::new(ProjectStore::open(&w.db).unwrap());
    let result = w.sync();
    assert_eq!(result.imported.len(), 2);
    {
        let store = lock(&w.state).unwrap();
        assert_eq!(store.attachment_bytes(&item).unwrap(), b"# External");
        assert_eq!(store.list_attachments(&w.node).unwrap().len(), 3);
        assert_eq!(
            store.get_graph(&w.node.project_id).unwrap().nodes[0]
                .notes
                .as_deref(),
            Some("Revised")
        );
        assert!(
            store
                .list_attachments(&w.node)
                .unwrap()
                .iter()
                .any(|a| a.filename == "source.txt" && a.size == 12)
        );
    }
    assert!(w.sync().imported.is_empty());
    disconnect(&w.state).unwrap();
    fs::write(&path, "Later").unwrap();
    assert_eq!(w.sync().files, 0);
    assert_eq!(
        lock(&w.state).unwrap().attachment_bytes(&item).unwrap(),
        b"# External"
    );
}

#[test]
fn protects_drafts_and_preserves_both_versions_of_a_conflict() {
    let w = Workspace::new();
    let item = w.add("Notes.md", b"Initial");
    w.sync();
    let path = w.folder().join("Notes.md");
    fs::write(&path, "Outside").unwrap();
    let report = sync(&w.state, Some(&w.node.node_id)).unwrap();
    assert!(report.imported.is_empty());
    lock(&w.state)
        .unwrap()
        .update_attachment(&item, "Inside", None)
        .unwrap();
    assert_eq!(w.sync().conflicts.len(), 1);
    assert_eq!(fs::read(&path).unwrap(), b"Inside");
    assert!(
        fs::read_dir(w.folder())
            .unwrap()
            .any(|p| fs::read(p.unwrap().path()).unwrap() == b"Outside")
    );
    assert!(w.sync().conflicts.is_empty());
    fs::write(&path, [0xff]).unwrap();
    assert_eq!(sync(&w.state, None).unwrap().issues.len(), 1);
    assert_eq!(
        lock(&w.state).unwrap().attachment_bytes(&item).unwrap(),
        b"Inside"
    );
}

#[test]
fn importing_shared_bytes_only_updates_the_edited_node() {
    let w = Workspace::new();
    let item = w.add("Shared.md", b"Same");
    let other = {
        let mut store = lock(&w.state).unwrap();
        let project = store
            .create(
                CreateProjectInput {
                    title: "Other".into(),
                    goal: None,
                },
                false,
            )
            .unwrap();
        let node = AttachmentNode {
            project_id: project.id,
            node_id: project.root.id,
        };
        let file = ImportFile::validate(Path::new("Other.md"), b"Same".to_vec()).unwrap();
        let shared = store.add_attachment(&node, file).unwrap();
        assert_eq!(shared.id, item.material_id);
        AttachmentRef {
            node,
            material_id: shared.id,
        }
    };
    assert_eq!(w.sync().files, 2);
    let path = fs::read_dir(&w.root)
        .unwrap()
        .map(|e| e.unwrap().path())
        .find(|p| {
            p.file_name()
                .unwrap()
                .to_string_lossy()
                .starts_with("Other")
        })
        .unwrap();
    let file = fs::read_dir(path)
        .unwrap()
        .next()
        .unwrap()
        .unwrap()
        .path()
        .join("Other.md");
    fs::write(file, "Edited").unwrap();
    let result = w.sync();
    assert_eq!(result.imported.len(), 1);
    assert_ne!(
        result.imported[0].material_id.as_ref().unwrap(),
        &other.material_id
    );
    assert_eq!(
        lock(&w.state).unwrap().attachment_bytes(&item).unwrap(),
        b"Same"
    );
    assert!(w.sync().imported.is_empty());
}

#[cfg(unix)]
#[test]
fn rejects_symlinks_and_does_not_replace_existing_files() {
    let w = Workspace::new();
    w.sync();
    let folder = w.folder();
    let other = w.root.join("unrelated.md");
    fs::write(&other, "Private").unwrap();
    std::os::unix::fs::symlink(&other, folder.join("Link.md")).unwrap();
    fs::write(folder.join("Collision.md"), "Unrelated").unwrap();
    w.add("Link.md", b"Link");
    w.add("Collision.md", b"Arbor");
    assert_eq!(sync(&w.state, None).unwrap().issues.len(), 2);
    assert_eq!(fs::read(&other).unwrap(), b"Private");
    assert_eq!(fs::read(folder.join("Collision.md")).unwrap(), b"Unrelated");
    fs::rename(&folder, w.root.join("previous")).unwrap();
    std::os::unix::fs::symlink(w.root.join("previous"), &folder).unwrap();
    assert!(!sync(&w.state, None).unwrap().issues.is_empty());
}

// Prepare a tracked pre-UUID layout with a baseline independent of disk edits.
fn legacy_file(w: &Workspace) -> (AttachmentRef, PathBuf, PathBuf) {
    let item = w.add("Guide.md", b"Initial");
    let (nodes, _) = snapshot(&w.state, w.root.to_str().unwrap()).unwrap();
    let node = &nodes[0];
    let project = labeled_folder(&w.root, &node.title, &node.project_id).unwrap();
    let old = labeled_folder(&project, &node.question, &node.node_id).unwrap();
    fs::create_dir_all(&old).unwrap();
    let previous = old.join("Guide.md");
    fs::write(&previous, "Initial").unwrap();
    let store = lock(&w.state).unwrap();
    let tracked = &node.items(&store).unwrap()[0];
    store.0.execute(
        "INSERT INTO folder_files(directory, relative_path, source, sha256) VALUES(?1, ?2, ?3, ?4)",
        params![w.root.to_str(), previous.strip_prefix(&w.root).unwrap().to_str(), tracked.source, tracked.hash],
    ).unwrap();
    (item, previous, project.join(&node.node_id).join("Guide.md"))
}

#[test]
fn migrates_tracked_markdown_and_preserves_unrelated_files_and_outside_edits() {
    let w = Workspace::new();
    let (item, old, new) = legacy_file(&w);
    let unrelated = old.with_file_name("Personal.txt");
    fs::write(&unrelated, "Leave alone").unwrap();
    fs::write(&old, "External edit").unwrap();
    lock(&w.state)
        .unwrap()
        .update_node(UpdateNodeInput {
            node_id: w.node.node_id.clone(),
            question: Some("Changed question".into()),
            notes: None,
        })
        .unwrap();
    assert_eq!(w.sync().imported.len(), 1);
    assert_eq!(
        lock(&w.state).unwrap().attachment_bytes(&item).unwrap(),
        b"External edit"
    );
    assert_eq!(fs::read(&new).unwrap(), b"External edit");
    assert!(!old.exists());
    assert_eq!(fs::read(&unrelated).unwrap(), b"Leave alone");
    assert!(w.sync().imported.is_empty());
}

#[test]
fn migration_never_overwrites_an_untracked_destination() {
    let w = Workspace::new();
    let (_, old, new) = legacy_file(&w);
    fs::create_dir(new.parent().unwrap()).unwrap();
    fs::write(&new, "Unrelated").unwrap();
    for _ in 0..2 {
        assert_eq!(sync(&w.state, None).unwrap().issues.len(), 1);
        assert_eq!(fs::read(&old).unwrap(), b"Initial");
        assert_eq!(fs::read(&new).unwrap(), b"Unrelated");
    }
}

#[test]
fn resumes_interrupted_uuid_migration_before_or_after_source_removal() {
    for removed in [false, true] {
        let mut w = Workspace::new();
        let (_, old, new) = legacy_file(&w);
        fs::write(&old, "Edited").unwrap();
        fs::create_dir(new.parent().unwrap()).unwrap();
        lock(&w.state)
            .unwrap()
            .0
            .execute(
                "UPDATE folder_files SET moving_sha256=?1",
                [digest(b"Edited")],
            )
            .unwrap();
        fs::copy(&old, &new).unwrap();
        if removed {
            fs::remove_file(&old).unwrap();
        }
        w.state = Mutex::new(ProjectStore::open(&w.db).unwrap());
        assert_eq!(w.sync().imported.len(), 1);
        assert_eq!(fs::read(&new).unwrap(), b"Edited");
        assert!(!old.exists());
        assert!(w.sync().imported.is_empty());
    }
}
