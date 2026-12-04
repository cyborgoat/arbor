// Generated from Rust IPC types. See AGENTS.md.

import type { ProviderError } from "./provider.gen";

export type SaveAnswerInput = { nodeId: string, text: string, };

export type AssessAnswerInput = { nodeId: string, runId: string, answerRevision: number, };

export type ReviewAssessmentInput = { assessmentId: string, acceptedLevel: number, };

export type AnswerState = { text: string, revision: number, masteryLevel: number, masteryRevision: number | null, };

export type NodeLearning = { answer: AnswerState, assessments: Array<Assessment>, };

export type Assessment = { id: string, answerRevision: number, model: string, rubricVersion: number, feedback: AssessmentFeedback, acceptedLevel: number | null, createdAt: string, };

export type AssessmentFeedback = { proposedLevel: number, rubric: RubricScores, evidence: string, feedback: string, };

export type RubricScores = { correctness: number, completeness: number, reasoning: number, application: number, misconceptions: number, };

export type LearningError = { "code": "provider", "detail": ProviderError } | { "code": "nodeNotFound" } | { "code": "answerTooLong" } | { "code": "emptyAnswer" } | { "code": "assessmentNotFound" } | { "code": "invalidReview" } | { "code": "inProgress" } | { "code": "stale" } | { "code": "storage" };
