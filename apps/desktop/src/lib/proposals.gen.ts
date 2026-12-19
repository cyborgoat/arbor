// Generated from Rust IPC types. See AGENTS.md.

import type { ProviderError } from "./provider.gen";

export type StartProposalInput = { projectId: string, targetNodeId: string, };

export type DuplicateCandidate = { nodeId: string, question: string, exact: boolean, canReuse: boolean, };

export type GraphSuggestion = { id: string, question: string, rationale: string, candidates: Array<DuplicateCandidate>, };

export type GraphProposal = { id: string, suggestions: Array<GraphSuggestion>, };

export type ProposalDecision = { "type": "create", suggestionId: string, question: string, } | { "type": "reuse", suggestionId: string, nodeId: string, };

export type AcceptProposalInput = { proposalId: string, decisions: Array<ProposalDecision>, };

export type AcceptProposalResult = { acceptedCount: number, createdNodeIds: Array<string>, remainingProposalId: string | null, };

export type ProposalError = { "code": "provider", "detail": ProviderError } | { "code": "projectNotFound" } | { "code": "targetNotFound" } | { "code": "proposalNotFound" } | { "code": "inProgress" } | { "code": "stale" } | { "code": "invalidDecision" } | { "code": "duplicateQuestion" } | { "code": "duplicateLink" } | { "code": "cycle" } | { "code": "storage" };

export type ProposalEvent = { "type": "ready", proposal: GraphProposal, } | { "type": "failed", error: ProposalError, };
