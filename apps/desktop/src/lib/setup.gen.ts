// Generated from Rust IPC types. See AGENTS.md.

import type { GraphProposal } from "./proposals.gen";

export type ProjectSetup = { "step": "questions", proposal: GraphProposal | null, } | { "step": "answers", questions: Array<SetupQuestion>, } | { "step": "complete" };

export type SetupQuestion = { nodeId: string, question: string, answered: boolean, };
