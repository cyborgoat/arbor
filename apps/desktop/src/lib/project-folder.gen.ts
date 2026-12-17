// Generated from Rust IPC types. See AGENTS.md.

export type FolderEdit = { nodeId: string, previousId: string | null, materialId: string | null, };

export type SyncReport = { files: number, imported: Array<FolderEdit>, conflicts: Array<string>, issues: Array<string>, };
