import { useNavigate } from "@tanstack/react-router";
import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import type { MaterialDraft } from "./material-buffer";
import { attachments } from "@/lib/attachments-ipc";
import type { Attachment, AttachmentNode } from "@/lib/attachments.gen";

export function nodeAttachments(node: AttachmentNode) {
  return queryOptions({
    queryKey: ["node-attachments", node.nodeId, node.projectId],
    queryFn: () => attachments.list(node),
  });
}

export function useAddMaterials(node: AttachmentNode) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const invalidate = () => client.invalidateQueries({ queryKey: ["node-attachments", node.nodeId] });
  const add = useMutation({
    mutationFn: () => attachments.add(node),
    onSuccess: (file) => file ? invalidate() : undefined,
  });
  const createNote = useMutation({
    mutationFn: () => attachments.createNote(node),
    onSuccess: async (file) => {
      await invalidate();
      await navigate({
        to: "/projects/$projectId/nodes/$nodeId/materials/$materialId",
        params: { ...node, materialId: file.id },
        search: { edit: true },
      });
    },
  });
  return { add, createNote, invalidate };
}

export const materialSaveKey = ["material-content"] as const;
export const materialContentKey = (nodeId: string, materialId: string) =>
  [...materialSaveKey, nodeId, materialId] as const;

export function useSaveMaterialContent(node: AttachmentNode, materialId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: materialContentKey(node.nodeId, materialId),
    scope: { id: `material:${node.nodeId}:${materialId}` },
    mutationFn: (input: MaterialDraft & { materialId: string }) =>
      attachments.update({
        item: { node, materialId: input.materialId },
        content: input.content,
        filename: input.filename,
      }),
    onSuccess: (saved, variables) => {
      const { materialId } = variables;
      queryClient.setQueriesData<Attachment[]>(
        { queryKey: ["node-attachments", node.nodeId] },
        (list) => {
          if (!list) return list;
          const withoutOld = list.filter((entry) => entry.id !== materialId && entry.id !== saved.id);
          return [...withoutOld, saved].sort((left, right) =>
            left.createdAt === right.createdAt
              ? left.id.localeCompare(right.id)
              : left.createdAt.localeCompare(right.createdAt),
          );
        },
      );
      queryClient.setQueryData(
        ["attachment-content", node.projectId, node.nodeId, saved.id],
        variables.content,
      );
      if (saved.id !== materialId) {
        queryClient.removeQueries({
          queryKey: ["attachment-content", node.projectId, node.nodeId, materialId],
        });
      }
    },
  });
}
