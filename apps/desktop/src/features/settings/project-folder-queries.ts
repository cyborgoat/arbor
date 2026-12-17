import { queryOptions } from "@tanstack/react-query";
import { projectFolder } from "@/lib/project-folder-ipc";

export const folderQuery = queryOptions({
  queryKey: ["project-folder"],
  queryFn: projectFolder.get,
  staleTime: Infinity,
});
