// Generated from Rust IPC types. See AGENTS.md.

export type AttachmentNode = { projectId: string, nodeId: string, };

export type AttachmentRef = { node: AttachmentNode, materialId: string, };

export type UpdateAttachmentInput = { item: AttachmentRef, content: string, filename: string | null, };

export type Attachment = { id: string, filename: string, mime: string, size: number, createdAt: string, studyGuide: boolean, };

export type ProjectMaterial = { nodeId: string, file: Attachment, };

export type AttachmentError = "nodeNotFound" | "notFound" | "alreadyAttached" | "guideExists" | "unsupported" | "tooLarge" | "read" | "write" | "storage";
