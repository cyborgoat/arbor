import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import * as graphIpc from "@/lib/graph-ipc";
import { nodeAnswerKey, nodeLearningQuery } from "@/features/learning/queries";
import type {
  CreateEdgeInput,
  CreateNodeInput,
  ProjectGraph,
  UpdateNodePositionInput,
} from "@/lib/graph.gen";

export const noteSaveKey = ["node-notes"] as const;
export const nodeNoteKey = (nodeId: string) => [...noteSaveKey, nodeId] as const;

export const graphQuery = (projectId: string) =>
  queryOptions({
    queryKey: ["graph", projectId],
    queryFn: () => graphIpc.getGraph(projectId),
    staleTime: Infinity,
  });

export function useCreateNode(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateNodeInput) => graphIpc.createNode(input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["graph", projectId] });
    },
  });
}

export function useSaveNodeNotes(nodeId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: nodeNoteKey(nodeId),
    scope: { id: `notes:${nodeId}` },
    mutationFn: (notes: string) => graphIpc.updateNode({ nodeId, question: null, notes }),
    onSuccess: (savedNode) => {
      queryClient.setQueriesData<ProjectGraph>({ queryKey: ["graph"] }, (graph) => {
        if (!graph?.nodes.some((node) => node.id === savedNode.id)) return graph;
        return { ...graph, nodes: graph.nodes.map((node) => node.id === savedNode.id ? savedNode : node) };
      });
    },
  });
}

export function useUpdateNodePosition(projectId: string) {
  const queryClient = useQueryClient();
  const queryKey = graphQuery(projectId).queryKey;
  return useMutation({
    scope: { id: `position:${projectId}` },
    mutationFn: (input: UpdateNodePositionInput) =>
      graphIpc.updateNodePosition(input),
    onMutate: ({ nodeId, canvasX, canvasY }) => {
      queryClient.setQueryData<ProjectGraph>(queryKey, (graph) => graph && ({
        ...graph,
        positions: graph.positions.map((position) => position.nodeId === nodeId
          ? { nodeId, canvasX, canvasY }
          : position),
      }));
    },
    onError: () => queryClient.invalidateQueries({ queryKey }),
  });
}

export function useDeleteNode(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ nodeId }: { nodeId: string }) =>
      graphIpc.deleteNode(projectId, nodeId),
    onSuccess: (_, { nodeId }) => {
      const cache = queryClient.getMutationCache();
      for (const mutationKey of [nodeNoteKey(nodeId), nodeAnswerKey(nodeId)]) {
        for (const mutation of cache.findAll({ mutationKey })) cache.remove(mutation);
      }
      void queryClient.invalidateQueries({ queryKey: nodeLearningQuery(nodeId).queryKey });
      void queryClient.invalidateQueries({ queryKey: ["graph", projectId] });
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
