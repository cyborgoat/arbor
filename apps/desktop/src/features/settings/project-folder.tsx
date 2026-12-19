import { useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { Folder, FolderOpen, FolderSync, RefreshCw, Unlink } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { invalidateMaterials } from "@/features/materials/material-queries";
import { editingNode } from "@/features/graph/unsaved-edits";
import { projectFolder } from "@/lib/project-folder-ipc";
import type { SyncReport } from "@/lib/project-folder.gen";
import { folderQuery } from "./project-folder-queries";

const syncKey = ["project-folder-sync"] as const;

// Keep the scan mounted across routes. All reads and writes are local, including
// the initial scan that picks up changes made while Arbor was closed.
export function ProjectFolderSync() {
  const client = useQueryClient();
  const folder = useQuery(folderQuery);
  const router = useRouter();
  const scan = useQuery({
    queryKey: [...syncKey, folder.data],
    enabled: Boolean(folder.data),
    refetchInterval: 10_000,
    refetchIntervalInBackground: true,
    queryFn: async () => {
      const result = await projectFolder.sync(editingNode());
      const changed = result.imported.filter((edit) => edit.materialId).map((edit) => edit.nodeId);
      if (changed.length) void invalidateMaterials(client, ...new Set(changed));
      for (const edit of result.imported) {
        if (!edit.materialId) {
          void client.invalidateQueries({ queryKey: ["graph"] });
          continue;
        }
        // A scan can outlive the route where it started.
        const to = "/projects/$projectId/nodes/$nodeId/materials/$materialId";
        const params = router.state.matches.find((match) => match.routeId === to)?.params;
        if (
          params && edit.nodeId === params.nodeId &&
          edit.previousId === params.materialId && edit.materialId !== edit.previousId
        ) {
          void router.navigate({
            to,
            params: { ...params, materialId: edit.materialId },
            replace: true,
          });
        }
        void client.invalidateQueries({
          predicate: ({ queryKey: key }) => key[0] === "attachment-content" && key[2] === edit.nodeId,
        });
      }
      if (result.conflicts.length) {
        toast.warning("Both versions were kept. Look for “External edit” beside the original file.", {
          description: result.conflicts[0], duration: 12000,
        });
      }
      return result;
    },
  });

  const problem = scan.error?.message ?? scan.data?.issues[0];
  useEffect(() => {
    if (problem) toast.warning("Project folder needs attention", { description: problem, id: "folder-sync" });
  }, [problem]);

  useEffect(() => {
    if (!folder.data) return;
    let timer: number | undefined;
    const unsubscribe = client.getMutationCache().subscribe((event) => {
      if (event.type !== "updated" || event.action.type !== "success") return;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void client.invalidateQueries({ queryKey: syncKey }), 300);
    });
    return () => {
      window.clearTimeout(timer);
      unsubscribe();
    };
  }, [client, folder.data]);
  return null;
}

export function ProjectFolderSettings() {
  const client = useQueryClient();
  const folder = useQuery(folderQuery);
  const scan = useQuery<SyncReport>({ queryKey: [...syncKey, folder.data], enabled: false });
  const change = useMutation({
    mutationFn: async (action: "choose" | "disconnect") => {
      if (action === "choose") return projectFolder.choose();
      await projectFolder.disconnect();
      return null;
    },
    onSuccess: (path) => client.setQueryData(folderQuery.queryKey, path),
    onError: (error) => toast.error(error.message),
  });
  const open = useMutation({
    mutationFn: projectFolder.open,
    onError: (error) => toast.error(error.message),
  });
  const error = folder.error ?? scan.error;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <FolderSync className="size-4 text-primary" aria-hidden="true" /> Project files
        </CardTitle>
        <CardDescription>
          Choose a private folder for all projects. Each project contains folders named by node ID.
          Editing a question keeps its files at the same path.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {folder.data && (
          <div className="space-y-1.5 py-1">
            <p className="text-sm font-medium wrap-anywhere">{folder.data}</p>
            <p role="status" className="text-xs text-muted-foreground">
              {scan.isFetching ? "Syncing…" : scan.data &&
                `${scan.data.files} ${scan.data.files === 1 ? "file" : "files"} · Last checked ${new Date(scan.dataUpdatedAt).toLocaleTimeString()}`}
            </p>
            {scan.data?.issues.map((issue, index) => (
              <p key={index} className="text-xs wrap-anywhere text-destructive">{issue}</p>
            ))}
          </div>
        )}
        <p className="text-xs leading-relaxed text-muted-foreground">
          Edits to synced Markdown files return to Arbor automatically. Finish editing in Arbor
          to pick up outside changes. Other attachments are exported only. Changing or disconnecting
          the folder leaves existing copies in place.
        </p>
        {error && <p role="alert" className="text-sm text-destructive">{error.message}</p>}
        <div className="flex flex-wrap gap-2">
          <Button size="sm" disabled={change.isPending || folder.isPending} onClick={() => change.mutate("choose")}>
            <Folder aria-hidden="true" />
            {folder.data ? "Change folder" : "Choose folder"}
          </Button>
          {folder.data && (
            <>
              <Button variant="outline" size="sm" disabled={open.isPending} onClick={() => open.mutate()}>
                <FolderOpen className="size-4" aria-hidden="true" /> Open folder
              </Button>
              <Button variant="outline" size="sm" disabled={scan.isFetching || change.isPending}
                onClick={() => void client.invalidateQueries({ queryKey: syncKey })}>
                <RefreshCw className="size-3.5" aria-hidden="true" /> Sync now
              </Button>
              <Button variant="ghost" size="sm" disabled={change.isPending} onClick={() => change.mutate("disconnect")}>
                <Unlink aria-hidden="true" /> Disconnect
              </Button>
            </>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
