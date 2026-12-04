import { queryOptions } from "@tanstack/react-query";
import { projects } from "@/lib/project-ipc";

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
