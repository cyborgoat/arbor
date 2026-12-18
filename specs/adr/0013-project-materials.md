# Project materials and stable node directories

## Materials

The sidebar lists attachments for the current project. One read-only Rust command joins project membership to attachment metadata. A row represents a node and material pair because multiple nodes can reference identical bytes. The graph supplies the question text. The client searches and filters this metadata offline without reading file contents. Node details retain their file manager.

## Folder sync

This revises the node naming rule in [0011](0011-project-folder.md). Project directories retain readable names. Node directories use full UUIDs so editing a question leaves tracked paths stable. The database remains authoritative. No folder paths travel in bundles.

The serialized sync scan migrates active files identified by their old sync records. It writes the disk digest to the local database before creating a copy without overwriting an existing destination. It verifies both copies before removing the source, then updates the tracked path while retaining the previous sync hash. This lets normal sync import external Markdown edits and detect simultaneous changes. A retry recognizes an interrupted copy by its recorded digest. Conflicting destinations, ambiguous historical copies and unsafe paths produce issues. Unrelated files stay in place.
