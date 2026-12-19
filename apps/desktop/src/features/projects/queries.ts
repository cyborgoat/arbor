import { projectMaterials } from "@/features/materials/material-queries";
import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import { projects } from "@/lib/project-ipc";
import type { UpdateProjectInput } from "@/lib/projects.gen";
import { clearGenerationHistory } from "@/features/learning/generation-history";
import { removeQuestionTarget } from "@/features/graph/question-generation";
import { graphQuery } from "@/features/graph/queries";

export const projectList = queryOptions({
  queryKey: ["projects", "list"],
  queryFn: projects.list,
});

export function projectDetails(id: string) {
  return queryOptions({
    queryKey: ["projects", "detail", id],
    queryFn: () => projects.get(id),
  });
}

export function projectSetup(projectId: string) {
  return queryOptions({
    queryKey: ["projects", "setup", projectId],
    queryFn: () => projects.getSetup(projectId),
  });
}

export function useUpdateProject() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateProjectInput) => projects.update(input),
    onSuccess: (updated) => {
      client.setQueryData(projectDetails(updated.id).queryKey, updated);
      void client.invalidateQueries({ queryKey: projectList.queryKey });
    },
  });
}

export function useSetProjectPinned() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, pinned }: { id: string; pinned: boolean }) => projects.setPinned(id, pinned),
    onSuccess: (updated) => {
      void client.invalidateQueries({ queryKey: projectList.queryKey });
      void client.invalidateQueries({ queryKey: projectDetails(updated.id).queryKey });
    },
  });
}

export function useDeleteProject() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => projects.remove(id),
    onSuccess: (_, deletedId) => {
      removeQuestionTarget(deletedId);
      clearGenerationHistory(deletedId);
      client.removeQueries({ queryKey: projectDetails(deletedId).queryKey });
      client.removeQueries({ queryKey: projectSetup(deletedId).queryKey });
      client.removeQueries({ queryKey: graphQuery(deletedId).queryKey });
      client.removeQueries({ queryKey: projectMaterials(deletedId).queryKey });
      void client.invalidateQueries({ queryKey: projectList.queryKey });
    },
  });
}
