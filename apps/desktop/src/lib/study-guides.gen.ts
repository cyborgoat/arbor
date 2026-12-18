// Generated from Rust IPC types. See AGENTS.md.

import type { ProviderError } from "./provider.gen";

export type GenerateStudyGuideInput = { projectId: string, nodeId: string, runId: string, };

export type StudyGuideAttachment = { id: string, filename: string, };

export type StudyGuideEvent = { "type": "preparing" } | { "type": "searchingWeb" } | { "type": "webResultsFound", count: number, } | { "type": "generating" } | { "type": "receiving" } | { "type": "preview", summary: string, } | { "type": "writingFile" };

export type StudyGuideError = { "code": "provider", "detail": ProviderError } | { "code": "nodeNotFound" } | { "code": "inProgress" } | { "code": "invalidReview" } | { "code": "unsupported" } | { "code": "tooLarge" } | { "code": "storage" };
