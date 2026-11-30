import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import * as graphIpc from "@/lib/graph-ipc";
import type {
  CreateEdgeInput,
  CreateNodeInput,
  UpdateNodeInput,
  UpdateNodePositionInput,
} from "@/lib/graph.gen";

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

export function useUpdateNode(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateNodeInput) => graphIpc.updateNode(input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["graph", projectId] });
    },
  });
}

export function useUpdateNodePosition(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateNodePositionInput) =>
      graphIpc.updateNodePosition(input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["graph", projectId] });
    },
  });
}

export function useDeleteNode(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ nodeId }: { nodeId: string }) =>
      graphIpc.deleteNode(projectId, nodeId),
    onSuccess: () => {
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
    mutationFn: ({ edgeId }: { edgeId: string }) =>
      graphIpc.deleteEdge(projectId, edgeId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["graph", projectId] });
    },
  });
}
