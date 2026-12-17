import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Link, getRouteApi, useBlocker, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, Check, Download, Pencil } from "lucide-react";
import { toast } from "sonner";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { PageChrome } from "@/components/ui/breadcrumbs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { attachments } from "@/lib/attachments-ipc";
import { registerEditorFlush } from "@/features/graph/unsaved-edits";
import { graphQuery } from "@/features/graph/queries";
import { projectCrumb, projectsCrumb } from "@/features/navigation/crumbs";
import { projectDetails } from "@/features/projects/queries";
import {
  attachmentTitle,
  isImageAttachment,
  isMarkdownFilename,
  isTextAttachment,
  withAttachmentExtension,
} from "./attachment-kind";
import { MarkdownEditorLazy } from "./markdown-editor";
import { AttachmentPreview } from "./attachment-preview";
import { materialBuffer, type MaterialDraft } from "./material-buffer";
import { nodeAttachments, useSaveMaterialContent } from "./material-queries";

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
  const params = route.useParams();
  const { edit } = route.useSearch();
  return <MaterialViewer key={params.nodeId + "/" + params.materialId} {...params} startEditing={Boolean(edit)} />;
}

function MaterialViewer({ projectId, nodeId, materialId, startEditing }: {
  projectId: string;
  nodeId: string;
  materialId: string;
  startEditing: boolean;
}) {
  const navigate = useNavigate();
  const nodeRef = { projectId, nodeId };
  const project = useQuery(projectDetails(projectId));
  const graph = useQuery(graphQuery(projectId));
  const node = graph.data?.nodes.find((entry) => entry.id === nodeId);
  const list = useQuery(nodeAttachments(nodeRef));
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

  const [editing, setEditing] = useState(startEditing);
  const [draft, setDraft] = useState<MaterialDraft>();
  const draftContent = draft?.content ?? content.data;
  const draftFilename = draft?.filename ?? file?.filename ?? "";
  const save = useSaveMaterialContent(nodeRef, materialId);
  const [buffer] = useState(() => materialBuffer(materialId, save.mutateAsync));
  const leaving = useRef(false);
  const [title, setTitle] = useState<string>();
  const selectTitle = useRef(startEditing);

  useEffect(() => registerEditorFlush(buffer.flush, editing ? nodeId : null), [buffer, editing, nodeId]);

  useBlocker({
    enableBeforeUnload: false,
    shouldBlockFn: async ({ current, next }) => {
      if (current.pathname === next.pathname) return false;
      leaving.current = true;
      const saved = await buffer.flush();
      if (!saved) leaving.current = false;
      return !saved;
    },
  });

  useEffect(() => {
    if (!draft) return;
    const handle = window.setTimeout(() => void buffer.flush(), 400);
    return () => window.clearTimeout(handle);
  }, [buffer, draft]);

  useEffect(() => {
    if (!save.isSuccess || save.data.id === materialId || leaving.current) return;
    void navigate({
      to: "/projects/$projectId/nodes/$nodeId/materials/$materialId",
      params: { projectId, nodeId, materialId: save.data.id },
      search: editing ? { edit: true } : {},
      replace: true,
    });
  }, [save.data, save.isSuccess, materialId, navigate, projectId, nodeId, editing]);

  const saveCopy = useMutation({
    mutationFn: async () => {
      if (!await buffer.flush()) return false;
      return attachments.save({ node: nodeRef, materialId: buffer.id });
    },
    onSuccess: (saved) => {
      if (saved) toast.success("Copy saved.");
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const projectTitle = project.data?.title ?? "Project";
  const filename = file?.filename ?? "Material";
  const backSearch = { node: nodeId, section: "materials" as const };
  const trail = [
    projectsCrumb(),
    projectCrumb(projectId, projectTitle),
  ];
  const saveError = save.error;
  const hasPendingEdits = draft && (normalizeContent(draft.content) !== save.variables?.content || draft.filename !== save.variables?.filename);

  function updateDraft(patch: Partial<MaterialDraft>) {
    if (!editing || draftContent === undefined) return;
    const next = { content: draftContent, filename: draftFilename, ...patch };
    if (next.content === draftContent && next.filename === draftFilename) return;
    setDraft(next);
    buffer.stage({ ...next, content: normalizeContent(next.content) });
  }

  if (!draft && (list.isError || (list.isSuccess && !file))) {
    return (
      <main className="flex min-h-0 flex-1 flex-col">
        <PageChrome leading={<SidebarTrigger />} breadcrumbs={[...trail, { label: "Missing file" }]} />
        <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center gap-3 px-4 py-8 sm:px-5">
          <p role="alert" className="text-sm text-destructive">
            {list.error?.message ?? "This attachment is no longer on the node."}
          </p>
          <Button asChild variant="outline" size="compact" className="w-fit">
            <Link to="/projects/$projectId" params={{ projectId }} search={{}}>
              <ArrowLeft className="size-3.5" aria-hidden="true" /> Graph
            </Link>
          </Button>
        </div>
      </main>
    );
  }

  if (file && !isTextAttachment(file)) {
    return (
      <main className="flex min-h-0 flex-1 flex-col">
        <PageChrome leading={<SidebarTrigger />} breadcrumbs={[...trail, { label: filename }]} />
        <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center gap-3 px-4 py-8 sm:px-5">
          <h1 className="max-w-full truncate text-lg font-semibold">{filename}</h1>
          {isImageAttachment(file) ? (
            <AttachmentPreview node={nodeRef} file={file} />
          ) : (
            <p className="text-sm text-muted-foreground">Save a copy to open this PDF in your preferred viewer.</p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline" size="compact">
              <Link to="/projects/$projectId" params={{ projectId }} search={{}}>
                <ArrowLeft className="size-3.5" aria-hidden="true" /> Graph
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
        leading={<SidebarTrigger />}
        breadcrumbs={[
          ...trail,
          { label: attachmentTitle(draftFilename || filename) },
        ]}
      />

      <article className="mx-auto flex w-full max-w-3xl min-h-0 flex-1 flex-col px-4 pt-4 pb-5 sm:px-5 sm:pt-5 sm:pb-6">
        <header className="mb-3 space-y-1.5">
          <div className="flex items-center justify-between gap-3">
            <Button asChild variant="ghost" size="compact" className="-ml-2 text-muted-foreground hover:text-foreground">
              <Link to="/projects/$projectId" params={{ projectId }} search={{}}>
                <ArrowLeft className="size-3.5" aria-hidden="true" /> Graph
              </Link>
            </Button>
            <div className="flex shrink-0 items-center gap-2">
              <span role="status" className="text-xs font-medium text-muted-foreground">
                {editing
                  ? save.isPending || (hasPendingEdits && !saveError)
                    ? "Saving…"
                    : save.isSuccess
                      ? "Saved"
                      : ""
                  : ""}
              </span>
              {editing ? (
                <Button
                  size="compact"
                  variant="ghost"
                  onClick={async () => {
                    if (await buffer.flush()) {
                      setDraft(undefined);
                      setEditing(false);
                    }
                  }}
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
                      onClick={() => setEditing(true)}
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
          {editing && file && draftContent !== undefined ? (
            <Input
              autoFocus={startEditing}
              onFocus={(event) => {
                if (!selectTitle.current) return;
                event.currentTarget.select();
                selectTitle.current = false;
              }}
              aria-label="Title"
              value={title ?? attachmentTitle(draftFilename)}
              onBlur={() => setTitle(undefined)}
              onChange={(event) => {
                setTitle(event.target.value);
                updateDraft({ filename: withAttachmentExtension(event.target.value, file.filename) });
              }}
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
                  onClick={() => void buffer.flush()}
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
