import type { QueryClient } from "@tanstack/react-query";
import { learning } from "@/lib/learning-ipc";
import { awaitPendingAnswerSaves, nodeLearningQuery } from "./queries";

export type PendingSetupAssessment = {
  nodeId: string;
  answerRevision: number;
};

// Keep a small number of confirmed requests in flight, starting the next as soon as one finishes.
export async function runSetupAssessments(
  pending: PendingSetupAssessment[],
  assess: (item: PendingSetupAssessment) => Promise<void>,
) {
  const queue = pending.values();
  async function worker() {
    for (const item of queue) await assess(item);
  }
  await Promise.all(Array.from({ length: Math.min(3, pending.length) }, worker));
}

/** Always read live learning records from Rust; never prefer the TanStack cache. */
export async function collectSetupAssessments(
  client: QueryClient,
  questions: Array<{ nodeId: string }>,
): Promise<PendingSetupAssessment[]> {
  await awaitPendingAnswerSaves(client);
  const pending: PendingSetupAssessment[] = [];
  for (const question of questions) {
    const record = await learning.get(question.nodeId);
    if (!record.answer.text.trim()) continue;
    const alreadyCurrent = record.assessments.some(
      (assessment) => assessment.answerRevision === record.answer.revision,
    );
    if (alreadyCurrent) continue;
    pending.push({ nodeId: question.nodeId, answerRevision: record.answer.revision });
  }
  return pending;
}

/** Re-read the node before assess so the revision matches SQLite. */
export async function freshAssessmentTarget(nodeId: string): Promise<PendingSetupAssessment | "skip" | "empty"> {
  const record = await learning.get(nodeId);
  if (!record.answer.text.trim()) return "empty";
  const alreadyCurrent = record.assessments.some(
    (assessment) => assessment.answerRevision === record.answer.revision,
  );
  if (alreadyCurrent) return "skip";
  return { nodeId, answerRevision: record.answer.revision };
}

export function syncLearningCache(client: QueryClient, nodeId: string) {
  return client.invalidateQueries({ queryKey: nodeLearningQuery(nodeId).queryKey });
}
