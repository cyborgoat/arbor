// Generated from Rust IPC types. See AGENTS.md.

export type CreateProjectInput = { title: string, goal: string | null, };

export type UpdateProjectInput = { id: string, title: string, goal: string | null, };

export type ProjectSummary = { id: string, title: string, goal: string | null, pinned: boolean, nodeCount: number, updatedAt: string, setupPending: boolean, };

export type RootNode = { id: string, question: string, };

export type Project = { id: string, title: string, goal: string | null, pinned: boolean, root: RootNode, createdAt: string, updatedAt: string, setupPending: boolean, };

export type ProjectError = "invalidTitle" | "invalidGoal" | "setupIncomplete" | "notFound" | "storage";
