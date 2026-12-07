import { useEffect, useRef, useState, type Ref } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, FileText, Image, MoreHorizontal, Paperclip, Trash2, X } from "lucide-react";
import { ActionMenu, ActionMenuItem } from "@/components/ui/action-menu";
import { Button } from "@/components/ui/button";
import { attachments } from "@/lib/attachments-ipc";
import type { Attachment, AttachmentNode } from "@/lib/attachments.gen";

export function NodeAttachments({ projectId, nodeId, headingRef }: AttachmentNode & { headingRef: Ref<HTMLHeadingElement> }) {
  const client = useQueryClient();
  const node = { projectId, nodeId };
  const queryKey = ["node-attachments", nodeId, projectId];
  const list = useQuery({ queryKey, queryFn: () => attachments.list(node) });
  const [previewId, setPreviewId] = useState<string>();
  const invalidate = () => client.invalidateQueries({ queryKey: ["node-attachments", nodeId] });
  const add = useMutation({
    mutationFn: () => attachments.add(node),
    onSuccess: (file) => file ? invalidate() : undefined,
  });
  const action = useMutation({
    mutationFn: async ({ file, type }: { file: Attachment; type: "remove" | "save" }) => {
      const item = { node, materialId: file.id };
      if (type === "save") return await attachments.save(item) ? "Copy saved." : "";
      await attachments.remove(item);
      return "";
    },
    onSuccess: async (_, { file, type }) => {
      if (type === "remove") {
        setPreviewId((current) => current === file.id ? undefined : current);
        await invalidate();
      }
    },
  });
  const preview = list.data?.find((file) => file.id === previewId);

  return (
    <section aria-labelledby="node-attachments-title" className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h3 ref={headingRef} tabIndex={-1} id="node-attachments-title" className="text-sm font-semibold text-muted-foreground">
          Attachments
        </h3>
        <Button
          size="compact"
          variant="ghost"
          disabled={add.isPending || action.isPending}
          onClick={() => {
            action.reset();
            add.mutate();
          }}
        >
          <Paperclip size={14} aria-hidden="true" /> {add.isPending ? "Attaching…" : "Attach file"}
        </Button>
      </div>
      {list.isPending && <p role="status" className="text-xs text-muted-foreground">Loading attachments…</p>}
      {list.isError && (
        <div className="flex flex-wrap items-center gap-2">
          <p role="alert" className="text-sm text-destructive">{list.error.message}</p>
          <Button size="compact" variant="ghost" onClick={() => void list.refetch()}>Try again</Button>
        </div>
      )}
      {list.data?.length === 0 && <p className="text-xs text-muted-foreground">Text, images, and PDFs up to 10 MiB.</p>}
      <ul className="divide-y divide-border">
        {list.data?.map((file) => {
          const isImage = file.mime.startsWith("image/");
          return (
            <li key={file.id} className="flex min-w-0 items-center gap-2 py-1.5">
              {isImage ? <Image size={15} aria-hidden="true" /> : <FileText size={15} aria-hidden="true" />}
              {file.mime === "application/pdf" ? (
                <span className="min-w-0 flex-1 truncate text-sm" title={file.filename}>{file.filename}</span>
              ) : (
                <button
                  type="button"
                  className="min-w-0 flex-1 truncate rounded text-left text-sm hover:underline"
                  aria-expanded={file.id === previewId}
                  aria-label={`Preview ${file.filename}`}
                  title={file.filename}
                  onClick={() => setPreviewId((current) => current === file.id ? undefined : file.id)}
                >
                  {file.filename}
                </button>
              )}
              {file.mime === "application/pdf" && <span className="text-xs text-muted-foreground">PDF</span>}
              <ActionMenu
                label={`Actions for ${file.filename}`}
                icon={<MoreHorizontal size={16} aria-hidden="true" />}
                iconOnly
                disabled={action.isPending || add.isPending}
              >
                <ActionMenuItem onSelect={() => {
                  add.reset();
                  action.mutate({ file, type: "save" });
                }}>
                  <Download size={15} aria-hidden="true" /> Save a copy
                </ActionMenuItem>
                <ActionMenuItem className="text-destructive" onSelect={() => {
                  if (window.confirm(`Remove “${file.filename}” from this node?`)) {
                    add.reset();
                    action.mutate({ file, type: "remove" });
                  }
                }}>
                  <Trash2 size={15} aria-hidden="true" /> Remove attachment
                </ActionMenuItem>
              </ActionMenu>
            </li>
          );
        })}
      </ul>
      {(add.error ?? action.error) && <p role="alert" className="text-sm text-destructive">{(add.error ?? action.error)?.message}</p>}
      {action.data && <p role="status" className="text-xs text-muted-foreground">{action.data}</p>}
      {preview && <AttachmentPreview key={preview.id} file={preview} node={node} onClose={() => setPreviewId(undefined)} />}
    </section>
  );
}

const textPreviewLength = 128 * 1024;

function AttachmentPreview({ file, node, onClose }: { file: Attachment; node: AttachmentNode; onClose: () => void }) {
  const imageElement = useRef<HTMLImageElement>(null);
  const [brokenImage, setBrokenImage] = useState(false);
  const isImage = file.mime.startsWith("image/");
  const query = useQuery({
    queryKey: ["attachment-preview", node.projectId, node.nodeId, file.id],
    queryFn: async () => {
      const response = await attachments.read({ node, materialId: file.id });
      const buffer = Array.isArray(response) ? Uint8Array.from(response).buffer : response;
      return isImage ? new Blob([buffer], { type: file.mime }) : new TextDecoder().decode(buffer);
    },
    gcTime: 0,
  });
  const image = query.data instanceof Blob ? query.data : undefined;
  const text = typeof query.data === "string" ? query.data : undefined;

  useEffect(() => {
    const element = imageElement.current;
    if (!image || !element) return;
    const url = URL.createObjectURL(image);
    element.src = url;
    return () => URL.revokeObjectURL(url);
  }, [image]);

  return (
    <div className="overflow-hidden rounded-lg border border-border bg-background">
      <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-1">
        <span className="truncate text-xs font-semibold">{file.filename}</span>
        <Button size="icon" variant="ghost" title="Close preview" aria-label="Close attachment preview" onClick={onClose}>
          <X size={15} aria-hidden="true" />
        </Button>
      </div>
      <div className="max-h-72 overflow-auto p-3">
        {query.isPending && <p role="status" className="text-sm text-muted-foreground">Loading preview…</p>}
        {query.error && <p role="alert" className="text-sm text-destructive">{query.error.message}</p>}
        {brokenImage && <p role="alert" className="text-sm text-destructive">This image couldn’t be displayed.</p>}
        {image && !brokenImage && <img ref={imageElement} alt={file.filename} onError={() => setBrokenImage(true)} className="mx-auto max-h-64 max-w-full object-contain" />}
        {text !== undefined && (
          <>
            <pre className="text-xs whitespace-pre-wrap wrap-anywhere">{text.slice(0, textPreviewLength)}</pre>
            {text.length > textPreviewLength && <p className="mt-2 text-xs text-muted-foreground">Save a copy to read the full file.</p>}
          </>
        )}
      </div>
    </div>
  );
}
