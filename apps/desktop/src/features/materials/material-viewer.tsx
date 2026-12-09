import { useEffect, useState } from "react";
import { useMutation, useMutationState, useQuery } from "@tanstack/react-query";
import { Link, getRouteApi, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, Check, Download, Pencil } from "lucide-react";
import { toast } from "sonner";
import { PageChrome } from "@/components/ui/breadcrumbs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { attachments } from "@/lib/attachments-ipc";
import { graphQuery } from "@/features/graph/queries";
import { homeCrumb, projectCrumb, projectsCrumb } from "@/features/navigation/crumbs";
import { projectDetails } from "@/features/projects/queries";
import {
  attachmentTitle,
  isMarkdownFilename,
  isTextAttachment,
  withAttachmentExtension,
} from "./attachment-kind";
import { MarkdownEditorLazy } from "./markdown-editor";
import { materialContentKey, useSaveMaterialContent } from "./material-queries";

const route = getRouteApi("/projects/$projectId/nodes/$nodeId/materials/$materialId");

function normalizeContent(value: string) {
  return value.length > 0 ? value : "\n";
}

/** Drop seed markers that break MDXEditor rich-text parsing. */
function sanitizeEditorMarkdown(value: string) {
  return value
    .replace(/^[ \t]*\[\/\/\]:[ \t]*#[ \t]*\(arbor-note:[^)]+\)[ \t]*\r?\n?/gm, "")
    .replace(/\n{3,}/g, "\n\n");
}

export function MaterialViewerPage() {
  const { projectId, nodeId, materialId } = route.useParams();
  const navigate = useNavigate();
  const nodeRef = { projectId, nodeId };
  const project = useQuery(projectDetails(projectId));
  const graph = useQuery(graphQuery(projectId));
  const node = graph.data?.nodes.find((entry) => entry.id === nodeId);
  const list = useQuery({
    queryKey: ["node-attachments", nodeId, projectId],
    queryFn: () => attachments.list(nodeRef),
  });
  const file = list.data?.find((entry) => entry.id === materialId);
  const content = useQuery({
    queryKey: ["attachment-content", projectId, nodeId, materialId],
    enabled: Boolean(file && isTextAttachment(file)),
    queryFn: async () => {
      const response = await attachments.read({
        node: nodeRef,
        materialId,
      });
      const buffer = Array.isArray(response) ? Uint8Array.from(response).buffer : response;
      return sanitizeEditorMarkdown(new TextDecoder().decode(buffer));
    },
  });

  const latestSave = useMutationState({
    filters: { mutationKey: materialContentKey(nodeId, materialId), exact: true },
    select: (mutation) => mutation.state,
  }).at(-1);
  const [draft, setDraft] = useState<{ materialId: string; content: string; filename: string } | null>(null);
  const [editSession, setEditSession] = useState<{ materialId: string; editing: boolean }>({
    materialId,
    editing: false,
  });
  const editing = editSession.materialId === materialId && editSession.editing;
  const save = useSaveMaterialContent(nodeRef, materialId);

  const activeDraft = draft?.materialId === materialId ? draft : null;
  const draftContent = activeDraft?.content ?? content.data;
  const draftFilename = activeDraft?.filename ?? file?.filename ?? "";

  const { mutate: saveMaterial } = save;
  useEffect(() => {
    if (!editing || !file || content.data === undefined || !activeDraft) return;
    if (activeDraft.content === content.data && activeDraft.filename === file.filename) return;
    const failedVariables = latestSave?.status === "error"
      ? latestSave.variables as { content: string; filename: string | null } | undefined
      : undefined;
    if (
      failedVariables
      && failedVariables.content === normalizeContent(activeDraft.content)
      && (failedVariables.filename ?? file.filename) === activeDraft.filename
    ) {
      return;
    }

    const handle = window.setTimeout(() => {
      const filenameChanged = activeDraft.filename !== file.filename;
      saveMaterial({
        content: normalizeContent(activeDraft.content),
        filename: filenameChanged ? activeDraft.filename : null,
      });
    }, 400);
    return () => window.clearTimeout(handle);
  }, [activeDraft, content.data, editing, file, latestSave, saveMaterial]);

  useEffect(() => {
    if (!save.isSuccess || !save.data) return;
    if (save.data.id === materialId) return;
    void navigate({
      to: "/projects/$projectId/nodes/$nodeId/materials/$materialId",
      params: { projectId, nodeId, materialId: save.data.id },
      replace: true,
    });
  }, [save.data, save.isSuccess, materialId, navigate, projectId, nodeId]);

  const saveCopy = useMutation({
    mutationFn: () => attachments.save({ node: nodeRef, materialId }),
    onSuccess: (saved) => {
      if (saved) toast.success("Copy saved.");
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const projectTitle = project.data?.title ?? "Project";
  const nodeLabel = node?.question ?? "Node";
  const filename = file?.filename ?? "Material";
  const backSearch = { node: nodeId, section: "materials" as const };
  const trail = [
    homeCrumb(),
    projectsCrumb(),
    projectCrumb(projectId, projectTitle, { search: backSearch }),
  ];
  const isSaving = latestSave?.status === "pending";
  const saveError = latestSave?.status === "error" ? latestSave.error : null;

  function updateDraft(patch: Partial<{ content: string; filename: string }>) {
    if (!file || content.data === undefined) return;
    setDraft({
      materialId,
      content: patch.content ?? draftContent ?? content.data,
      filename: patch.filename ?? draftFilename,
    });
  }

  if (list.isError || (list.isSuccess && !file)) {
    return (
      <main className="flex min-h-0 flex-1 flex-col">
        <PageChrome breadcrumbs={[...trail, { label: "Missing file" }]} />
        <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center gap-3 px-4 py-8 sm:px-5">
          <p role="alert" className="text-sm text-destructive">
            {list.error?.message ?? "This attachment is no longer on the node."}
          </p>
          <Button asChild variant="outline" size="compact" className="w-fit">
            <Link to="/projects/$projectId" params={{ projectId }} search={backSearch}>
              <ArrowLeft className="size-3.5" aria-hidden="true" /> Back
            </Link>
          </Button>
        </div>
      </main>
    );
  }

  if (file && !isTextAttachment(file)) {
    return (
      <main className="flex min-h-0 flex-1 flex-col">
        <PageChrome breadcrumbs={[...trail, { label: filename }]} />
        <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center gap-3 px-4 py-8 sm:px-5">
          <p className="text-sm text-muted-foreground">
            Only text and Markdown materials open in the editor. Save a copy to open this file elsewhere.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline" size="compact">
              <Link to="/projects/$projectId" params={{ projectId }} search={backSearch}>
                <ArrowLeft className="size-3.5" aria-hidden="true" /> Back
              </Link>
            </Button>
            <Button size="compact" disabled={saveCopy.isPending} onClick={() => saveCopy.mutate()}>
              <Download className="size-3.5" aria-hidden="true" />
              {saveCopy.isPending ? "Saving…" : "Save a copy"}
            </Button>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="flex min-h-0 flex-1 flex-col bg-[radial-gradient(120%_80%_at_50%_-10%,color-mix(in_srgb,var(--accent)_55%,transparent),transparent_55%)]">
      <PageChrome
        breadcrumbs={[
          ...trail,
          {
            label: nodeLabel,
            node: (
              <Link to="/projects/$projectId" params={{ projectId }} search={backSearch} title={nodeLabel}>
                {nodeLabel}
              </Link>
            ),
          },
          { label: attachmentTitle(draftFilename || filename) },
        ]}
      />

      <article className="mx-auto flex w-full max-w-3xl min-h-0 flex-1 flex-col px-4 pt-4 pb-5 sm:px-5 sm:pt-5 sm:pb-6">
        <header className="mb-3 space-y-1.5">
          <div className="flex items-center justify-between gap-3">
            <Button asChild variant="ghost" size="compact" className="-ml-2 text-muted-foreground hover:text-foreground">
              <Link to="/projects/$projectId" params={{ projectId }} search={backSearch}>
                <ArrowLeft className="size-3.5" aria-hidden="true" /> Back
              </Link>
            </Button>
            <div className="flex shrink-0 items-center gap-2">
              <span role="status" className="text-xs font-medium text-muted-foreground">
                {editing
                  ? isSaving
                    ? "Saving…"
                    : latestSave?.status === "success"
                      ? "Saved"
                      : ""
                  : ""}
              </span>
              {editing ? (
                <Button
                  size="compact"
                  variant="ghost"
                  onClick={() => setEditSession({ materialId, editing: false })}
                  aria-label="Done editing"
                >
                  <Check className="size-3.5" aria-hidden="true" />
                  Done
                </Button>
              ) : (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      disabled={!file || draftContent === undefined}
                      onClick={() => setEditSession({ materialId, editing: true })}
                      aria-label="Edit material"
                    >
                      <Pencil className="size-3.5" aria-hidden="true" />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent side="bottom">Edit</TooltipContent>
                </Tooltip>
              )}
              <Button
                size="compact"
                variant="ghost"
                disabled={!file || saveCopy.isPending}
                onClick={() => saveCopy.mutate()}
              >
                <Download className="size-3.5" aria-hidden="true" />
                {saveCopy.isPending ? "Saving…" : "Save a copy"}
              </Button>
            </div>
          </div>
          {editing ? (
            <Input
              aria-label="Title"
              value={attachmentTitle(draftFilename)}
              onChange={(event) =>
                updateDraft({
                  filename: withAttachmentExtension(event.target.value, file?.filename ?? draftFilename),
                })
              }
              className="h-auto border-0 bg-transparent px-0 text-2xl font-medium tracking-tight shadow-none focus-visible:ring-0 [font-family:var(--font-display)]"
            />
          ) : (
            <h1 className="text-2xl font-medium tracking-tight [font-family:var(--font-display)]">
              {attachmentTitle(draftFilename || filename)}
            </h1>
          )}
          {node && (
            <p className="text-sm text-muted-foreground">
              From{" "}
              <Link
                to="/projects/$projectId"
                params={{ projectId }}
                search={backSearch}
                className="font-medium text-foreground underline decoration-border underline-offset-3 hover:text-primary hover:decoration-primary"
              >
                {node.question}
              </Link>
            </p>
          )}
        </header>

        {(list.isPending || content.isPending || project.isPending) && draftContent === undefined && (
          <div role="status" aria-label="Loading material" className="space-y-3">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-[92%]" />
            <Skeleton className="h-4 w-[84%]" />
            <Skeleton className="mt-6 h-32 w-full rounded-xl" />
          </div>
        )}

        {content.isError && (
          <div className="space-y-3 rounded-xl border border-destructive/20 bg-destructive/5 p-4">
            <p role="alert" className="text-sm text-destructive">{content.error.message}</p>
            <Button variant="outline" size="compact" onClick={() => void content.refetch()}>
              Try again
            </Button>
          </div>
        )}

        {draftContent !== undefined && (
          <div className="flex min-h-0 flex-1 flex-col gap-3">
            <MarkdownEditorLazy
              value={draftContent}
              onChange={(next) => updateDraft({ content: next })}
              readOnly={!editing}
              fillHeight
              placeholder={
                isMarkdownFilename(draftFilename)
                  ? "Write your note in Markdown…"
                  : "Edit this text file…"
              }
            />
            {editing && saveError && (
              <div className="space-y-2">
                <p role="alert" className="text-sm text-destructive">
                  {saveError instanceof Error ? saveError.message : "Couldn’t save this material."}
                </p>
                <Button
                  variant="outline"
                  size="compact"
                  onClick={() =>
                    save.mutate({
                      content: normalizeContent(draftContent),
                      filename: draftFilename === file?.filename ? null : draftFilename,
                    })
                  }
                >
                  Retry save
                </Button>
              </div>
            )}
          </div>
        )}
      </article>
    </main>
  );
}
