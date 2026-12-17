# 0011. Optional project folder

**Status** Accepted

Learners can read project materials outside Arbor and edit existing Markdown files with their preferred editor. SQLite remains the source for the graph, membership, answers, assessments, and attachment links. The project folder is optional and local to the installation.

## Decisions

- Rust accepts a directory only through the native picker. Only the main window can configure, open, disconnect, or sync it. The location and per-file SHA-256 baselines stay in SQLite and out of project bundles.
- Generate a directory per project and node, including empty nodes. Use readable names with short ID suffixes and number duplicate filenames. Export attachment bytes unchanged and expose existing node notes as Markdown.
- Compare Arbor and disk against their last common content. Import valid changes to tracked Markdown through existing storage methods, including copy-on-write for shared attachment bytes. Keep other file types export-only. Skip external imports for a node being edited until the user finishes.
- Run scans on startup, after saves, periodically, and on demand. Serialize scans and folder changes in Rust. A missing directory or failed scan leaves the local workspace usable.
- If both versions changed, preserve the outside version beside the file before writing Arbor’s version. Skip symlinks and unrelated files. A missing file is recreated. Deletion and renaming outside Arbor never remove data from the database.

## Consequences

The selected folder contains readable copies. Cloud software or other users with access to it may read those copies. Renaming or deleting items in Arbor can leave earlier copies on disk. Disconnecting stops sync without erasing files. Use a project bundle for a full backup.
