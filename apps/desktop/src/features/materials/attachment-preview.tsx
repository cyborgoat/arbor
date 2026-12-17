import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { attachments } from "@/lib/attachments-ipc";
import type { Attachment, AttachmentNode } from "@/lib/attachments.gen";

export function AttachmentPreview({ file, node, onClose }: { file: Attachment; node: AttachmentNode; onClose?: () => void }) {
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
      {onClose && <div className="flex items-center justify-between gap-2 border-b border-border/75 bg-muted/40 px-3 py-1.5">
        <span className="truncate text-xs font-semibold">{file.filename}</span>
        <Button size="icon-sm" variant="ghost" title="Close preview" aria-label="Close attachment preview" onClick={onClose}>
          <X className="size-3.5" aria-hidden="true" />
        </Button>
      </div>}
      <div className={onClose ? "max-h-72 overflow-auto p-3.5" : "overflow-auto p-3.5"}>
        {query.isPending && <Skeleton className="h-24 w-full rounded-lg" />}
        {query.error && <p role="alert" className="text-sm text-destructive">{query.error.message}</p>}
        {brokenImage && <p role="alert" className="text-sm text-destructive">This image couldn’t be displayed.</p>}
        {image && !brokenImage && (
          <img
            ref={imageElement}
            alt={file.filename}
            onError={() => setBrokenImage(true)}
            className={onClose ? "mx-auto max-h-64 max-w-full rounded-lg object-contain" : "mx-auto max-h-[60vh] max-w-full object-contain"}
          />
        )}
      </div>
    </div>
  );
}
