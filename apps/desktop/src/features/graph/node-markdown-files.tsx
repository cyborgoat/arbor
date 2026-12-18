import { useNavigate } from "@tanstack/react-router";
import { FileText } from "lucide-react";
import { ActionMenu, ActionMenuItem } from "@/components/ui/action-menu";
import { Button } from "@/components/ui/button";
import { MaterialIcon } from "@/features/materials/material-icon";
import type { Attachment } from "@/lib/attachments.gen";

export function NodeMarkdownFiles({ nodeId, files }: { nodeId: string; files: Attachment[] }) {
  const navigate = useNavigate({ from: "/projects/$projectId" });
  function open(file: Attachment) {
    void navigate({
      to: "/projects/$projectId/nodes/$nodeId/materials/$materialId",
      params: { nodeId, materialId: file.id },
    });
  }

  return (
    <div
      className="nodrag nopan -mt-0.5 -mr-0.5 shrink-0"
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => event.stopPropagation()}
    >
      {files.length === 1 ? (
        <Button
          variant="secondary"
          size="icon"
          title={files[0].filename}
          aria-label={`Open ${files[0].filename}`}
          onClick={() => open(files[0])}
        >
          <MaterialIcon file={files[0]} />
        </Button>
      ) : (
        <ActionMenu
          label={`Show ${files.length} Markdown files`}
          variant="secondary"
          iconOnly
          icon={
            <span className="relative">
              <FileText size={16} aria-hidden="true" />
              <span className="absolute -top-2 -right-2 grid h-3.5 min-w-3.5 place-items-center rounded-full bg-primary px-0.5 text-[9px] leading-none font-semibold text-primary-foreground">
                {files.length}
              </span>
            </span>
          }
        >
          {files.map((file) => (
            <ActionMenuItem key={file.id} onSelect={() => open(file)}>
              <MaterialIcon file={file} />
              <span className="max-w-64 truncate" title={file.filename}>{file.filename}</span>
            </ActionMenuItem>
          ))}
        </ActionMenu>
      )}
    </div>
  );
}
