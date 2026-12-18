import { useState, useSyncExternalStore } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  Download, FilePlus2, FileText, MoreHorizontal, Paperclip, Trash2,
} from "lucide-react";
import { ActionMenu, ActionMenuItem, ActionMenuSeparator } from "@/components/ui/action-menu";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { StudyGuideAction } from "@/features/learning/study-guide-action";
import {
  getStudyGuidePendingSnapshot, subscribeStudyGuidePending,
} from "@/features/learning/study-guide-pending";
import {
  attachmentKindLabel,
  isImageAttachment,
  isMarkdownFilename,
  isPdfAttachment,
  isTextAttachment,
} from "@/features/materials/attachment-kind";
import { AttachmentPreview } from "@/features/materials/attachment-preview";
import { MaterialIcon } from "@/features/materials/material-icon";
import { nodeAttachments, projectMaterials, useAddMaterials } from "@/features/materials/material-queries";
import { RemoveFileDialog, useFileAction } from "@/features/materials/file-actions";
import type { Attachment, AttachmentNode } from "@/lib/attachments.gen";

export function NodeFileList({ projectId, nodeId, onManage }: AttachmentNode & { onManage: () => void }) {
  const list = useQuery(projectMaterials(projectId));
  const files = list.data?.filter((entry) => entry.nodeId === nodeId);
  return (
    <section aria-labelledby="node-files-title" className="space-y-2 border-t border-border/80 pt-3">
      <div className="flex items-center justify-between gap-2">
        <h3 id="node-files-title" className="text-sm font-semibold">Files</h3>
        <Button size="compact" variant="outline" onClick={onManage}>
          <Paperclip className="size-3.5" aria-hidden="true" /> Manage files
        </Button>
      </div>
      {list.isPending && <Skeleton className="h-9 w-full rounded-lg" />}
      {list.isError && (
        <div className="flex items-center justify-between gap-2">
          <p role="alert" className="text-xs text-destructive">{list.error.message}</p>
          <Button size="compact" variant="outline" onClick={() => void list.refetch()}>Try again</Button>
        </div>
      )}
      {files?.length === 0 && <p className="text-sm text-muted-foreground">No files attached yet.</p>}
      {files && files.length > 0 && (
        <ul className="-mx-2 space-y-0.5">
          {files.map(({ file }) => (
            <li key={file.id}>
              <Link
                to="/projects/$projectId/nodes/$nodeId/materials/$materialId"
                params={{ projectId, nodeId, materialId: file.id }}
                search={{}}
                className="flex items-center gap-2.5 rounded-lg px-2 py-2 text-sm font-medium hover:bg-muted"
                title={file.filename}
              >
                <MaterialIcon file={file} />
                <span className="flex-1 truncate">{file.filename}</span>
                <span className="shrink-0 text-xs font-normal text-muted-foreground">{attachmentKindLabel(file)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function NodeAttachments({ projectId, nodeId, question }: AttachmentNode & { question: string }) {
  const navigate = useNavigate();
  const node = { projectId, nodeId };
  const list = useQuery(nodeAttachments(node));
  const [previewId, setPreviewId] = useState<string>();
  const [pendingRemove, setPendingRemove] = useState<Attachment | null>(null);
  const pendingSnapshot = useSyncExternalStore(
    subscribeStudyGuidePending,
    getStudyGuidePendingSnapshot,
    getStudyGuidePendingSnapshot,
  );
  const { add, createNote } = useAddMaterials();
  const action = useFileAction(node, (file) => {
    setPreviewId((current) => current === file.id ? undefined : current);
  });
  const preview = list.data?.find((file) => file.id === previewId);
  const generating = pendingSnapshot.has(nodeId);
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
          Files
        </h3>
        <div className="flex flex-wrap items-center gap-2">
          <StudyGuideAction {...node} question={question} disabled={busy} />
          <Button
            size="compact"
            variant="outline"
            disabled={busy}
            onClick={() => {
              action.reset();
              add.reset();
              createNote.mutate(node);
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
              add.mutate(node);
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

      {list.data && list.data.length > 0 && (
        <ul className="-mx-2 divide-y divide-border/60">
          {list.data?.map((file) => {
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
                className={`flex min-w-0 items-center gap-2.5 rounded-lg px-2 py-2.5 transition-colors ${isPreviewing ? "bg-accent/55" : "hover:bg-muted/45"}`}
              >
                <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground">
                  <MaterialIcon file={file} />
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

      {(add.error ?? action.error ?? createNote.error) && (
        <p role="alert" className="text-xs font-medium text-destructive">
          {(add.error ?? action.error ?? createNote.error)?.message}
        </p>
      )}

      {preview && isImageAttachment(preview) && (
        <AttachmentPreview key={preview.id} file={preview} node={node} onClose={() => setPreviewId(undefined)} />
      )}

      {pendingRemove && (
        <RemoveFileDialog
          file={pendingRemove}
          onCancel={() => setPendingRemove(null)}
          onRemove={() => {
            add.reset();
            createNote.reset();
            action.mutate({ file: pendingRemove, type: "remove" });
          }}
        />
      )}
    </section>
  );
}
