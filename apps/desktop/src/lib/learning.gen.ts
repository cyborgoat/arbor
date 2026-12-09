// Generated from Rust IPC types. See AGENTS.md.

import type { ProviderError } from "./provider.gen";

export type SaveAnswerInput = { nodeId: string, text: string, };

export type RecordUnknownAnswerInput = { nodeId: string, };

export type AssessAnswerInput = { nodeId: string, runId: string, answerRevision: number, };

export type DeleteAssessmentInput = { assessmentId: string, };

export type SetManualMasteryInput = { nodeId: string, masteryLevel: number | null, };

export type SetStudyGuideRevealedInput = { nodeId: string, revealed: boolean, };

export type PickedAnswerText = { text: string, };

export type AnswerState = { text: string, revision: number, masteryLevel: number, manualMasteryLevel: number | null, assessedMasteryLevel: number, masteryRevision: number | null, studyGuideRevealed: boolean, };

export type NodeLearning = { answer: AnswerState, assessments: Array<Assessment>, };

export type Assessment = { id: string, answerRevision: number, model: string, rubricVersion: number, feedback: AssessmentFeedback, acceptedLevel: number, answerText: string, createdAt: string, };

export type AssessmentFeedback = { proposedLevel: number, rubric: RubricScores, evidence: string, feedback: string, };

export type RubricScores = { correctness: number, completeness: number, reasoning: number, application: number, misconceptions: number, };

export type LearningError = { "code": "provider", "detail": ProviderError } | { "code": "nodeNotFound" } | { "code": "answerTooLong" } | { "code": "emptyAnswer" } | { "code": "assessmentNotFound" } | { "code": "invalidReview" } | { "code": "invalidMasteryLevel" } | { "code": "inProgress" } | { "code": "stale" } | { "code": "unsupportedFile" } | { "code": "fileTooLarge" } | { "code": "fileRead" } | { "code": "storage" };
