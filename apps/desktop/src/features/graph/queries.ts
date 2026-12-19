import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import * as graphIpc from "@/lib/graph-ipc";
import { nodeAnswerKey, nodeLearningQuery } from "@/features/learning/queries";
import type {
  CreateEdgeInput,
  CreateLinkedNodeInput,
  ProjectGraph,
  UpdateNodePositionInput,
} from "@/lib/graph.gen";
import { invalidateMaterials } from "@/features/materials/material-queries";
import { removeQuestionTarget } from "./question-generation";
import type { Arrangement } from "./graph-layout";

export const graphPositionKey = (projectId: string) => ["graph-position", projectId] as const;

export const graphQuery = (projectId: string) =>
  queryOptions({
    queryKey: ["graph", projectId],
    queryFn: () => graphIpc.getGraph(projectId),
    staleTime: Infinity,
  });

export function useCreateNode(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateLinkedNodeInput) => graphIpc.createNode(input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["graph", projectId] });
    },
  });
}

export function useUpdateNodePosition(projectId: string) {
  const queryClient = useQueryClient();
  const queryKey = graphQuery(projectId).queryKey;
  return useMutation({
    mutationKey: graphPositionKey(projectId),
    scope: { id: `position:${projectId}` },
    mutationFn: (input: UpdateNodePositionInput) =>
      graphIpc.updateNodePosition(input),
    onMutate: ({ nodeId, canvasX, canvasY }) => {
      queryClient.setQueryData<ProjectGraph>(queryKey, (graph) => {
        if (!graph) return graph;
        const position = graph.positions.find((saved) => saved.nodeId === nodeId);
        if (!position || (position.canvasX === canvasX && position.canvasY === canvasY)) return graph;
        return {
          ...graph,
          layoutRoutes: [],
          positions: graph.positions.map((position) => position.nodeId === nodeId
            ? { nodeId, canvasX, canvasY }
            : position),
        };
      });
    },
    onError: () => queryClient.invalidateQueries({ queryKey }),
  });
}

export function useSaveGraphLayout(projectId: string) {
  const queryClient = useQueryClient();
  const queryKey = graphQuery(projectId).queryKey;
  return useMutation({
    scope: { id: `position:${projectId}` },
    mutationFn: async ({ graph, centerNodeId }: { graph: ProjectGraph; centerNodeId: string }) => {
      let worker: Worker | undefined;
      let arrangement: Arrangement;
      try {
        worker = new Worker(new URL("./graph-layout.worker.ts", import.meta.url), { type: "module" });
        const layoutWorker = worker;
        arrangement = await new Promise((resolve, reject) => {
          layoutWorker.onmessage = ({ data }) => data ? resolve(data) : reject(new Error("Layout failed"));
          layoutWorker.onerror = reject;
          layoutWorker.onmessageerror = reject;
          layoutWorker.postMessage({ graph, centerNodeId });
        });
      } catch (error) {
        throw new Error("Arbor couldn’t arrange the graph. Try Arrange graph again.", { cause: error });
      } finally {
        worker?.terminate();
      }
      await graphIpc.saveGraphLayout({ projectId, ...arrangement });
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey }),
  });
}

export function useDeleteNode(projectId: string, onDeleted: (nodeId: string) => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ nodeId }: { nodeId: string }) =>
      graphIpc.deleteNode(projectId, nodeId),
    onSuccess: async (_, { nodeId }) => {
      removeQuestionTarget(projectId, nodeId);
      const cache = queryClient.getMutationCache();
      for (const mutation of cache.findAll({ mutationKey: nodeAnswerKey(nodeId) })) {
        cache.remove(mutation);
      }
      await Promise.all([
        invalidateMaterials(queryClient, nodeId),
        queryClient.invalidateQueries({ queryKey: nodeLearningQuery(nodeId).queryKey }),
        queryClient.invalidateQueries({ queryKey: ["graph", projectId] }),
      ]);
      onDeleted(nodeId);
    },
  });
}

export function useCreateEdge(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateEdgeInput) => graphIpc.createEdge(input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["graph", projectId] });
    },
  });
}

export function useDeleteEdge(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (edgeIds: string[]) => {
      for (const edgeId of edgeIds) await graphIpc.deleteEdge(projectId, edgeId);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["graph", projectId] }),
  });
}
