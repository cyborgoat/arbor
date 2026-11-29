// Generated from Rust IPC types. See AGENTS.md.

export type CreateProjectInput = { title: string, goal: string | null, };

export type ProjectSummary = { id: string, title: string, updatedAt: string, };

export type RootNode = { id: string, question: string, };

export type Project = { id: string, title: string, goal: string | null, root: RootNode, createdAt: string, updatedAt: string, };

export type ProjectError = "invalidTitle" | "invalidGoal" | "notFound" | "storage";
