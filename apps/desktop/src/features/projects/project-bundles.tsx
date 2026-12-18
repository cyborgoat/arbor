import { projectMaterials } from "@/features/materials/material-queries";
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { graphQuery } from "@/features/graph/queries";
import { projectBundles } from "@/lib/project-bundle-ipc";
import type { BundleImportChoice, BundleImportResult } from "@/lib/project-bundles.gen";
import type { Project, ProjectSummary } from "@/lib/projects.gen";
import { projectDetails, projectList, projectSetup } from "./queries";

type ImportConflict = Extract<BundleImportResult, { status: "conflict" }>;

export function useProjectBundles() {
  const client = useQueryClient();
  const navigate = useNavigate();
  const [conflict, setConflict] = useState<ImportConflict | null>(null);

  async function refreshProject(project: Project) {
    const detailKey = projectDetails(project.id).queryKey;
    await client.cancelQueries({ queryKey: detailKey });
    client.setQueryData(detailKey, project);
    client.removeQueries({ queryKey: graphQuery(project.id).queryKey });
    client.removeQueries({ queryKey: projectMaterials(project.id).queryKey });
    client.removeQueries({ queryKey: projectSetup(project.id).queryKey });
    void client.invalidateQueries({ queryKey: projectList.queryKey });
  }

  function openProject(project: Project, replaced = false) {
    toast.success(replaced ? `Replaced “${project.title}”.` : `Imported “${project.title}”.`);
    void navigate({ to: "/projects/$projectId", params: { projectId: project.id } });
  }

  const pick = useMutation({
    mutationFn: projectBundles.pick,
    onSuccess: async (result) => {
      if (result?.status === "imported") await refreshProject(result.project);
    },
    onError: (error) => toast.error(error.message),
  });
  const resolve = useMutation({
    mutationFn: ({ token, choice }: { token: string; choice: BundleImportChoice }) =>
      projectBundles.resolve(token, choice),
    onSuccess: async (project) => {
      if (project) await refreshProject(project);
    },
    onError: (error) => toast.error(error.message),
    onSettled: () => setConflict(null),
  });
  const save = useMutation({
    mutationFn: (project: ProjectSummary) => projectBundles.export(project.id),
    onSuccess: (saved, project) => {
      if (saved) toast.success(`Exported “${project.title}”.`);
    },
    onError: (error) => toast.error(error.message),
  });

  return {
    conflict,
    resolving: resolve.isPending,
    busy: pick.isPending || resolve.isPending || save.isPending || conflict !== null,
    status: save.isPending
      ? `Exporting “${save.variables.title}”…`
      : pick.isPending ? "Opening project bundle…" : "",
    pick: () => pick.mutate(undefined, {
      onSuccess: (result) => {
        if (result?.status === "conflict") setConflict(result);
        if (result?.status === "imported") openProject(result.project);
      },
    }),
    save: save.mutate,
    resolve: (choice: BundleImportChoice) => {
      if (!conflict || resolve.isPending) return;
      resolve.mutate({ token: conflict.token, choice }, {
        onSuccess: (project) => {
          if (project) openProject(project, choice === "replace");
        },
      });
    },
  };
}

export function BundleConflictDialog({
  conflict,
  resolving,
  onChoose,
  onCloseAutoFocus,
}: {
  conflict: ImportConflict | null;
  resolving: boolean;
  onChoose: (choice: BundleImportChoice) => void;
  onCloseAutoFocus: (event: Event) => void;
}) {
  if (!conflict) return null;
  return (
    <AlertDialog open onOpenChange={(open) => { if (!open && !resolving) onChoose("cancel"); }}>
      <AlertDialogContent onCloseAutoFocus={onCloseAutoFocus}>
        <AlertDialogHeader>
          <AlertDialogTitle>This project already exists</AlertDialogTitle>
          <AlertDialogDescription>
            Keep both versions of “{conflict.existingTitle}”, or replace the existing project with the bundle.
            Replacing discards changes made since the bundle was exported.
          </AlertDialogDescription>
        </AlertDialogHeader>
        {resolving && <p role="status" className="text-sm text-muted-foreground">Finishing import…</p>}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={resolving}>Cancel</AlertDialogCancel>
          <Button variant="outline" disabled={resolving} onClick={() => onChoose("keepBoth")}>
            Keep both
          </Button>
          <Button variant="destructive" disabled={resolving} onClick={() => onChoose("replace")}>
            Replace project
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
