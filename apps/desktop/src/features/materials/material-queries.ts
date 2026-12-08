import { useMutation, useQueryClient } from "@tanstack/react-query";
import { attachments } from "@/lib/attachments-ipc";
import type { Attachment, AttachmentNode, UpdateAttachmentInput } from "@/lib/attachments.gen";

export const materialSaveKey = ["material-content"] as const;
export const materialContentKey = (nodeId: string, materialId: string) =>
  [...materialSaveKey, nodeId, materialId] as const;

export function useSaveMaterialContent(node: AttachmentNode, materialId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: materialContentKey(node.nodeId, materialId),
    scope: { id: `material:${node.nodeId}:${materialId}` },
    mutationFn: (input: Omit<UpdateAttachmentInput, "item">) =>
      attachments.update({
        item: { node, materialId },
        content: input.content,
        filename: input.filename,
      }),
    onSuccess: (saved, variables) => {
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
