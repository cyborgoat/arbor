import type { QueryClient } from "@tanstack/react-query";
import { learning } from "@/lib/learning-ipc";
import { answerSaveKey, nodeLearningQuery } from "./queries";

export type PendingSetupAssessment = {
  nodeId: string;
  answerRevision: number;
};

const answerSaveFilters = { mutationKey: answerSaveKey } as const;

/** Wait until no node-answer mutations are in flight. */
export async function awaitPendingAnswerSaves(client: QueryClient) {
  if (client.isMutating(answerSaveFilters) === 0) return;
  const cache = client.getMutationCache();
  await new Promise<void>((resolve) => {
    const unsubscribe = cache.subscribe(() => {
      if (client.isMutating(answerSaveFilters) === 0) {
        unsubscribe();
        resolve();
      }
    });
    if (client.isMutating(answerSaveFilters) === 0) {
      unsubscribe();
      resolve();
    }
  });
}

/** Always read live learning records from Rust; never prefer the TanStack cache. */
export async function collectSetupAssessments(
  _client: QueryClient,
  questions: Array<{ nodeId: string }>,
): Promise<PendingSetupAssessment[]> {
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
