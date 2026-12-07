# Graph centers and node attachments

The graph center belongs to a project's view. The original topic still governs project setup and root protection. The radial arrangement transaction saves the selected center alongside node positions and edge routes after checking the previous center, positions, and links. The center points to a project membership so removing that membership restores the original topic. The canvas starts in full view and can filter by prerequisite depth and branch direction around the center.

Attachments belong to canonical nodes and can be accessed from projects that include those nodes. Arbor copies selected files of up to 10 MiB into SQLite. This keeps link creation and cleanup in the same transaction as the managed bytes. SHA-256 deduplicates bytes across nodes, and each node retains its own filename. Removing the last link removes the material record.

Rust owns the native import and save dialogs. The main window can request attachment previews by project, node, and material ID. Text and Markdown render as plain text, and images use local object URLs. PDFs and other supported files can be saved as copies. Provider requests exclude attachments.
