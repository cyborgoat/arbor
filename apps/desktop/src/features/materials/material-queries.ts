import { useNavigate } from "@tanstack/react-router";
import { type QueryClient, queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import type { MaterialDraft } from "./material-buffer";
import { attachments } from "@/lib/attachments-ipc";
import type { Attachment, AttachmentNode, ProjectMaterial } from "@/lib/attachments.gen";

export const projectMaterialsKey = ["project-materials"] as const;

export function projectMaterials(projectId: string) {
  return queryOptions({
    queryKey: [...projectMaterialsKey, projectId],
    queryFn: () => attachments.listProject(projectId),
    staleTime: Infinity,
  });
}

// A canonical node can be visible in multiple project libraries.
export async function invalidateMaterials(client: QueryClient, ...nodeIds: string[]) {
  await Promise.all([
    client.invalidateQueries({ queryKey: projectMaterialsKey }),
    ...nodeIds.map((id) => client.invalidateQueries({ queryKey: ["node-attachments", id] })),
  ]);
}

export function nodeAttachments(node: AttachmentNode) {
  return queryOptions({
    queryKey: ["node-attachments", node.nodeId, node.projectId],
    queryFn: () => attachments.list(node),
  });
}

export function useAddMaterials() {
  const client = useQueryClient();
  const navigate = useNavigate();
  const invalidate = (...nodeIds: string[]) => invalidateMaterials(client, ...nodeIds);
  const add = useMutation({
    mutationFn: attachments.add,
    onSuccess: (file, node) => file ? invalidate(node.nodeId) : undefined,
  });
  const createNote = useMutation({
    mutationFn: attachments.createNote,
    onSuccess: async (file, node) => {
      await invalidate(node.nodeId);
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
      queryClient.setQueriesData<ProjectMaterial[]>({ queryKey: projectMaterialsKey }, (list) =>
        list?.map((entry) => entry.nodeId === node.nodeId && entry.file.id === materialId
          ? { ...entry, file: saved } : entry),
      );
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
