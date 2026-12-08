import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Download, FilePlus2, FileText, Image, MoreHorizontal, Paperclip, Trash2, X } from "lucide-react";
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
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  attachmentKindLabel,
  isImageAttachment,
  isMarkdownFilename,
  isPdfAttachment,
  isTextAttachment,
} from "@/features/materials/attachment-kind";
import { attachments } from "@/lib/attachments-ipc";
import type { Attachment, AttachmentNode } from "@/lib/attachments.gen";

export function NodeAttachments({ projectId, nodeId }: AttachmentNode) {
  const navigate = useNavigate();
  const client = useQueryClient();
  const node = { projectId, nodeId };
  const queryKey = ["node-attachments", nodeId, projectId];
  const list = useQuery({ queryKey, queryFn: () => attachments.list(node) });
  const [previewId, setPreviewId] = useState<string>();
  const [pendingRemove, setPendingRemove] = useState<Attachment | null>(null);
  const invalidate = () => client.invalidateQueries({ queryKey: ["node-attachments", nodeId] });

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
  const busy = add.isPending || createNote.isPending || action.isPending;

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

      {list.data?.length === 0 && (
        <div className="rounded-xl border border-dashed border-input/90 bg-muted/25 px-4 py-6 text-center text-xs text-muted-foreground">
          Create a markdown note or attach local text, Markdown, images, or PDFs up to 10 MiB. Everything stays on this device.
        </div>
      )}

      {list.data && list.data.length > 0 && (
        <ul className="divide-y divide-border/75 overflow-hidden rounded-xl border border-border/85 bg-card">
          {list.data.map((file) => {
            const isImage = isImageAttachment(file);
            const isPdf = isPdfAttachment(file);
            const isText = isTextAttachment(file);
            const isPreviewing = file.id === previewId;
            const openLabel = isMarkdownFilename(file.filename)
              ? `Edit ${file.filename}`
              : isText
                ? `Open ${file.filename}`
                : `Preview ${file.filename}`;
            return (
              <li
                key={file.id}
                className={`flex min-w-0 items-center gap-2.5 px-3 py-2 transition-colors ${isPreviewing ? "bg-accent/55" : "hover:bg-muted/45"}`}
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
                <Badge variant="muted" className="px-2 py-0 text-[10px]">
                  {attachmentKindLabel(file)}
                </Badge>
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

      {(add.error ?? action.error ?? createNote.error) && (
        <p role="alert" className="text-xs font-medium text-destructive">
          {(add.error ?? action.error ?? createNote.error)?.message}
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
