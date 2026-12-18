import {
  queryOptions,
  useMutation,
  useQueryClient,
  type QueryClient,
  type QueryFilters,
} from "@tanstack/react-query";
import { learning } from "@/lib/learning-ipc";
import type { NodeLearning } from "@/lib/learning.gen";
import type { ProjectGraph } from "@/lib/graph.gen";

export const answerSaveKey = ["node-answer"] as const;
export const nodeAnswerKey = (nodeId: string) => [...answerSaveKey, nodeId] as const;
export const nodeUnknownKey = (nodeId: string) => ["node-unknown", nodeId] as const;
export const assessmentKey = ["assess-answer"] as const;
export const nodeAssessmentKey = (nodeId: string) => [...assessmentKey, nodeId] as const;

export const UNKNOWN_ANSWER_TEXT = "I don't know.";

export function isUnknownAnswerText(text: string) {
  return text.trim() === UNKNOWN_ANSWER_TEXT;
}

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

const containingGraphs = (nodeId: string): QueryFilters => ({
  queryKey: ["graph"],
  predicate: ({ state }) =>
    (state.data as ProjectGraph | undefined)?.nodes.some((node) => node.id === nodeId) ?? true,
});

export const nodeLearningQuery = (nodeId: string) =>
  queryOptions({
    queryKey: ["node-learning", nodeId],
    queryFn: () => learning.get(nodeId),
    staleTime: Infinity,
  });

export function useSaveAnswer(nodeId: string, refreshProgress?: () => Promise<void>) {
  const client = useQueryClient();
  const { queryKey } = nodeLearningQuery(nodeId);
  const mutationKey = nodeAnswerKey(nodeId);
  return useMutation({
    mutationKey,
    scope: { id: `learning:${nodeId}` },
    mutationFn: (text: string) => learning.save({ nodeId, text }),
    onSuccess: async (answer) => {
      if (client.isMutating({ mutationKey, exact: true }) === 1) {
        await client.cancelQueries({ queryKey });
        client.setQueryData<NodeLearning>(queryKey, (record) => record && ({ ...record, answer }));
      }
    },
    onSettled: async () => {
      if (client.isMutating({ mutationKey, exact: true }) === 1) {
        await Promise.all([
          client.invalidateQueries({ queryKey }),
          client.invalidateQueries(containingGraphs(nodeId)),
          refreshProgress?.(),
        ]);
      }
    },
  });
}

export function useAssessAnswer(nodeId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationKey: nodeAssessmentKey(nodeId),
    mutationFn: ({ answerRevision, runId }: { answerRevision: number; runId: string }) =>
      learning.assess({ nodeId, answerRevision, runId }),
    onSuccess: () => client.invalidateQueries(containingGraphs(nodeId)),
    onSettled: () => client.invalidateQueries({ queryKey: nodeLearningQuery(nodeId).queryKey }),
  });
}

export function useDeleteAssessment(nodeId: string) {
  const client = useQueryClient();
  return useMutation({
    scope: { id: `learning:${nodeId}` },
    mutationFn: (assessmentId: string) => learning.delete({ assessmentId }),
    onSuccess: () => client.invalidateQueries(containingGraphs(nodeId)),
    onSettled: () => client.invalidateQueries({ queryKey: nodeLearningQuery(nodeId).queryKey }),
  });
}

export function useSetManualMastery(nodeId: string) {
  const client = useQueryClient();
  const { queryKey } = nodeLearningQuery(nodeId);
  return useMutation({
    scope: { id: `learning:${nodeId}` },
    mutationFn: (masteryLevel: number | null) => learning.setMastery({ nodeId, masteryLevel }),
    onSuccess: async (answer) => {
      client.setQueryData<NodeLearning>(queryKey, (record) => record && ({ ...record, answer }));
      await client.invalidateQueries(containingGraphs(nodeId));
    },
    onSettled: () => client.invalidateQueries({ queryKey }),
  });
}

export function useRecordUnknownAnswer(nodeId: string, refreshProgress?: () => Promise<void>) {
  const client = useQueryClient();
  const { queryKey } = nodeLearningQuery(nodeId);
  return useMutation({
    mutationKey: nodeUnknownKey(nodeId),
    scope: { id: `learning:${nodeId}` },
    mutationFn: async () => {
      await awaitPendingAnswerSaves(client);
      return learning.recordUnknown({ nodeId });
    },
    onSuccess: async (record) => {
      client.setQueryData<NodeLearning>(queryKey, record);
      await Promise.all([
        client.invalidateQueries(containingGraphs(nodeId)),
        refreshProgress?.(),
      ]);
    },
    onSettled: () => client.invalidateQueries({ queryKey }),
  });
}

