import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import {
  Download, FilePlus2, FileText, Image, MoreHorizontal, NotebookPen, Paperclip, Trash2, X,
} from "lucide-react";
import { toast } from "sonner";
import { ActionMenu, ActionMenuItem, ActionMenuSeparator } from "@/components/ui/action-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  beginStudyGuidePending,
  endStudyGuidePending,
  getStudyGuidePendingSnapshot,
  studyGuideEventLabel,
  subscribeStudyGuidePending,
  updateStudyGuidePendingStatus,
} from "@/features/learning/study-guide-pending";
import {
  attachmentKindLabel,
  isImageAttachment,
  isMarkdownFilename,
  isPdfAttachment,
  isStudyGuideAttachment,
  isTextAttachment,
} from "@/features/materials/attachment-kind";
import { attachments } from "@/lib/attachments-ipc";
import type { Attachment, AttachmentNode } from "@/lib/attachments.gen";
import { studyGuides } from "@/lib/study-guide-ipc";

export function NodeAttachments({ projectId, nodeId }: AttachmentNode) {
  const navigate = useNavigate();
  const client = useQueryClient();
  const node = { projectId, nodeId };
  const queryKey = ["node-attachments", nodeId, projectId];
  const list = useQuery({ queryKey, queryFn: () => attachments.list(node) });
  const [previewId, setPreviewId] = useState<string>();
  const [pendingRemove, setPendingRemove] = useState<Attachment | null>(null);
  const pendingSnapshot = useSyncExternalStore(
    subscribeStudyGuidePending,
    getStudyGuidePendingSnapshot,
    getStudyGuidePendingSnapshot,
  );
  const pendingGuide = pendingSnapshot.get(nodeId);
  const wasGenerating = useRef(false);
  const invalidate = () => client.invalidateQueries({ queryKey: ["node-attachments", nodeId] });

  useEffect(() => {
    if (wasGenerating.current && !pendingGuide) {
      void client.invalidateQueries({ queryKey: ["node-attachments", nodeId] });
    }
    wasGenerating.current = Boolean(pendingGuide);
  }, [client, nodeId, pendingGuide]);

  const add = useMutation({
    mutationFn: () => attachments.add(node),
    onSuccess: (file) => file ? invalidate() : undefined,
  });
  const createNote = useMutation({
    mutationFn: () => attachments.createNote(node),
    onSuccess: async (file) => {
      await invalidate();
      void navigate({
        to: "/projects/$projectId/nodes/$nodeId/materials/$materialId",
        params: { projectId, nodeId, materialId: file.id },
      });
    },
    onError: (error: Error) => toast.error(error.message),
  });
  const generateGuide = useMutation({
    mutationFn: async () => {
      const runId = crypto.randomUUID();
      beginStudyGuidePending({ projectId, nodeId, runId });
      try {
        return await studyGuides.generate({ projectId, nodeId, runId }, (event) => {
          updateStudyGuidePendingStatus(nodeId, runId, studyGuideEventLabel(event));
        });
      } finally {
        endStudyGuidePending(nodeId, runId);
      }
    },
    onSuccess: async () => {
      toast.success("Study guide ready.");
      await invalidate();
    },
    onError: (error: Error) => {
      if (error.message === "Study guide cancelled.") return;
      toast.error(error.message);
    },
  });
  const cancelGuide = useMutation({
    mutationFn: (runId: string) => studyGuides.cancel(runId),
  });
  const action = useMutation({
    mutationFn: async ({ file, type }: { file: Attachment; type: "remove" | "save" }) => {
      const item = { node, materialId: file.id };
      if (type === "save") return await attachments.save(item) ? "Copy saved." : "";
      await attachments.remove(item);
      return "";
    },
    onSuccess: async (message, { file, type }) => {
      if (type === "save" && message) {
        toast.success(message);
      }
      if (type === "remove") {
        setPreviewId((current) => current === file.id ? undefined : current);
        toast.success(`Removed “${file.filename}”.`);
        await invalidate();
      }
    },
  });
  const preview = list.data?.find((file) => file.id === previewId);
  const generating = Boolean(pendingGuide);
  const hasStudyGuide = list.data?.some((file) => isStudyGuideAttachment(file)) ?? false;
  const regeneratingExisting = Boolean(generating && hasStudyGuide);
  const cancelling = cancelGuide.isPending || cancelGuide.isSuccess;
  const busy =
    add.isPending
    || createNote.isPending
    || action.isPending
    || generateGuide.isPending
    || cancelGuide.isPending
    || generating;

  function openFile(file: Attachment) {
    if (isTextAttachment(file)) {
      void navigate({
        to: "/projects/$projectId/nodes/$nodeId/materials/$materialId",
        params: { projectId, nodeId, materialId: file.id },
      });
      return;
    }
    if (isImageAttachment(file)) {
      setPreviewId((current) => current === file.id ? undefined : file.id);
    }
  }

  return (
    <section aria-labelledby="node-materials-title" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="node-materials-title" className="text-sm font-semibold text-foreground">
          Materials
        </h3>
        <div className="flex flex-wrap items-center gap-2">
          {hasStudyGuide ? (
            <Tooltip>
              <TooltipTrigger asChild>
                <span className="inline-flex">
                  <Button size="compact" variant="outline" disabled>
                    <NotebookPen className="size-3.5" aria-hidden="true" />
                    Generate study guide
                  </Button>
                </span>
              </TooltipTrigger>
              <TooltipContent side="bottom" className="max-w-64 text-pretty">
                For learning, generate a study guide once. Delete the current study guide to generate again.
              </TooltipContent>
            </Tooltip>
          ) : (
            <Button
              size="compact"
              variant="outline"
              disabled={busy}
              onClick={() => {
                action.reset();
                add.reset();
                createNote.reset();
                cancelGuide.reset();
                generateGuide.mutate();
              }}
            >
              <NotebookPen className="size-3.5" aria-hidden="true" />
              {generating ? (
                <span className="shimmer">{pendingGuide?.status ?? "Generating…"}</span>
              ) : (
                "Generate study guide"
              )}
            </Button>
          )}
          <Button
            size="compact"
            variant="outline"
            disabled={busy}
            onClick={() => {
              action.reset();
              add.reset();
              createNote.mutate();
            }}
          >
            <FilePlus2 className="size-3.5" aria-hidden="true" />
            {createNote.isPending ? "Creating…" : "New note"}
          </Button>
          <Button
            size="compact"
            variant="outline"
            disabled={busy}
            onClick={() => {
              action.reset();
              createNote.reset();
              add.mutate();
            }}
          >
            <Paperclip className="size-3.5" aria-hidden="true" />
            {add.isPending ? "Attaching…" : "Attach file"}
          </Button>
        </div>
      </div>

      {list.isPending && (
        <div role="status" aria-label="Loading materials" className="space-y-2">
          <Skeleton className="h-10 w-full rounded-xl" />
          <Skeleton className="h-10 w-full rounded-xl" />
        </div>
      )}

      {list.isError && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-destructive/20 bg-destructive/5 p-3">
          <p role="alert" className="text-xs font-medium text-destructive">{list.error.message}</p>
          <Button size="compact" variant="outline" onClick={() => void list.refetch()}>Try again</Button>
        </div>
      )}

      {list.data?.length === 0 && !generating && (
        <div className="rounded-xl bg-muted/35 px-4 py-6 text-center text-xs text-muted-foreground">
          Create a markdown note or attach local text, Markdown, images, or PDFs up to 10 MiB. Everything stays on this device.
        </div>
      )}

      {(generating || (list.data && list.data.length > 0)) && (
        <ul className="-mx-2 divide-y divide-border/60">
          {generating && !regeneratingExisting && (
            <StudyGuideGeneratingRow
              status={pendingGuide?.status}
              cancelling={cancelling}
              onCancel={pendingGuide ? () => cancelGuide.mutate(pendingGuide.runId) : undefined}
            />
          )}
          {list.data?.map((file) => {
            const isImage = isImageAttachment(file);
            const isPdf = isPdfAttachment(file);
            const isText = isTextAttachment(file);
            const isGuide = isStudyGuideAttachment(file);
            const isPreviewing = file.id === previewId;
            const guideGenerating = generating && isGuide;
            const openLabel = isMarkdownFilename(file.filename)
              ? `Edit ${file.filename}`
              : isText
                ? `Open ${file.filename}`
                : `Preview ${file.filename}`;
            if (guideGenerating) {
              return (
                <StudyGuideGeneratingRow
                  key={file.id}
                  status={pendingGuide?.status}
                  cancelling={cancelling}
                  onCancel={pendingGuide ? () => cancelGuide.mutate(pendingGuide.runId) : undefined}
                />
              );
            }
            return (
              <li
                key={file.id}
                className={`flex min-w-0 items-center gap-2.5 rounded-lg px-2 py-2.5 transition-colors ${isPreviewing ? "bg-accent/55" : "hover:bg-muted/45"}`}
              >
                <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground">
                  {isImage ? <Image className="size-3.5" aria-hidden="true" /> : <FileText className="size-3.5" aria-hidden="true" />}
                </span>
                {isPdf ? (
                  <span className="min-w-0 flex-1 truncate text-sm font-medium" title={file.filename}>
                    {file.filename}
                  </span>
                ) : (
                  <button
                    type="button"
                    className="min-w-0 flex-1 truncate rounded text-left text-sm font-medium hover:text-primary hover:underline"
                    aria-expanded={isImage ? isPreviewing : undefined}
                    aria-label={openLabel}
                    title={file.filename}
                    onClick={() => openFile(file)}
                  >
                    {file.filename}
                  </button>
                )}
                <span className="shrink-0 text-xs text-muted-foreground">
                  {attachmentKindLabel(file)}
                </span>
                <ActionMenu
                  label={`Actions for ${file.filename}`}
                  icon={<MoreHorizontal className="size-4" aria-hidden="true" />}
                  iconOnly
                  disabled={busy}
                >
                  {isText && (
                    <ActionMenuItem onSelect={() => openFile(file)}>
                      <FileText className="size-4 text-muted-foreground" aria-hidden="true" />
                      {isMarkdownFilename(file.filename) ? "Edit note" : "Open"}
                    </ActionMenuItem>
                  )}
                  <ActionMenuItem
                    onSelect={() => {
                      add.reset();
                      createNote.reset();
                      action.mutate({ file, type: "save" });
                    }}
                  >
                    <Download className="size-4 text-muted-foreground" aria-hidden="true" /> Save a copy
                  </ActionMenuItem>
                  <ActionMenuSeparator />
                  <ActionMenuItem
                    className="text-destructive data-highlighted:bg-destructive/10 data-highlighted:text-destructive"
                    onSelect={() => setPendingRemove(file)}
                  >
                    <Trash2 className="size-4" aria-hidden="true" /> Remove
                  </ActionMenuItem>
                </ActionMenu>
              </li>
            );
          })}
        </ul>
      )}

      {(add.error ?? action.error ?? createNote.error ?? generateGuide.error) && (
        <p role="alert" className="text-xs font-medium text-destructive">
          {(add.error ?? action.error ?? createNote.error ?? generateGuide.error)?.message}
        </p>
      )}

      {preview && isImageAttachment(preview) && (
        <AttachmentPreview key={preview.id} file={preview} node={node} onClose={() => setPreviewId(undefined)} />
      )}

      <AlertDialog open={Boolean(pendingRemove)} onOpenChange={(open) => { if (!open) setPendingRemove(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove material?</AlertDialogTitle>
            <AlertDialogDescription>
              {pendingRemove
                ? `Remove “${pendingRemove.filename}” from this node?`
                : "Remove this material from this node?"}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className={buttonVariants({ variant: "destructive" })}
              onClick={() => {
                if (!pendingRemove) return;
                const file = pendingRemove;
                setPendingRemove(null);
                add.reset();
                createNote.reset();
                action.mutate({ file, type: "remove" });
              }}
            >
              Remove
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}

function StudyGuideGeneratingRow({
  status,
  cancelling,
  onCancel,
}: {
  status?: string;
  cancelling: boolean;
  onCancel?: () => void;
}) {
  const label = cancelling ? "Cancelling…" : status ?? "Generating…";
  return (
    <li
      className="flex min-w-0 items-center gap-2.5 rounded-lg px-2 py-2.5"
      aria-busy="true"
      aria-label={label}
    >
      <Skeleton className="size-7 shrink-0 rounded-lg" />
      <div className="min-w-0 flex-1 space-y-1.5">
        <Skeleton className="h-1.5 w-[11rem] max-w-full rounded-full" />
        <p role="status" className="shimmer truncate text-xs text-muted-foreground">
          {label}
        </p>
      </div>
      {onCancel && (
        <Button size="compact" variant="outline" disabled={cancelling} onClick={onCancel}>
          {cancelling ? "Cancelling…" : "Cancel"}
        </Button>
      )}
    </li>
  );
}

function AttachmentPreview({ file, node, onClose }: { file: Attachment; node: AttachmentNode; onClose: () => void }) {
  const imageElement = useRef<HTMLImageElement>(null);
  const [brokenImage, setBrokenImage] = useState(false);
  const query = useQuery({
    queryKey: ["attachment-preview", node.projectId, node.nodeId, file.id],
    queryFn: async () => {
      const response = await attachments.read({ node, materialId: file.id });
      const buffer = Array.isArray(response) ? Uint8Array.from(response).buffer : response;
      return new Blob([buffer], { type: file.mime });
    },
    gcTime: 0,
  });
  const image = query.data;

  useEffect(() => {
    const element = imageElement.current;
    if (!image || !element) return;
    const url = URL.createObjectURL(image);
    element.src = url;
    return () => URL.revokeObjectURL(url);
  }, [image]);

  return (
    <div className="animate-in fade-in-0 slide-in-from-top-1 overflow-hidden rounded-xl border border-border/85 bg-background duration-150">
      <div className="flex items-center justify-between gap-2 border-b border-border/75 bg-muted/40 px-3 py-1.5">
        <span className="truncate text-xs font-semibold">{file.filename}</span>
        <Button size="icon-sm" variant="ghost" title="Close preview" aria-label="Close attachment preview" onClick={onClose}>
          <X className="size-3.5" aria-hidden="true" />
        </Button>
      </div>
      <div className="max-h-72 overflow-auto p-3.5">
        {query.isPending && <Skeleton className="h-24 w-full rounded-lg" />}
        {query.error && <p role="alert" className="text-sm text-destructive">{query.error.message}</p>}
        {brokenImage && <p role="alert" className="text-sm text-destructive">This image couldn’t be displayed.</p>}
        {image && !brokenImage && (
          <img
            ref={imageElement}
            alt={file.filename}
            onError={() => setBrokenImage(true)}
            className="mx-auto max-h-64 max-w-full rounded-lg object-contain"
          />
        )}
      </div>
    </div>
  );
}
