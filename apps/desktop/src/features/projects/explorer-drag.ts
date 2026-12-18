import type { DragEvent } from "react";
import type { Attachment } from "@/lib/attachments.gen";

export type FileSource = { nodeId: string; file: Attachment };
const dragType = "application/x-arbor-attachment";

// Keep the source local to this Explorer. Drag data alone never authorizes a move.
export function explorerDrag(highlight: (nodeId?: string) => void) {
  let source: FileSource | undefined;

  function clear() {
    source = undefined;
    highlight();
  }

  function dragProps(nodeId: string, file: Attachment) {
    return {
      draggable: true,
      onDragStart(event: DragEvent) {
        event.dataTransfer.clearData();
        event.dataTransfer.setData(dragType, file.id);
        event.dataTransfer.effectAllowed = "move";
        source = { nodeId, file };
      },
      onDragEnd: clear,
    };
  }

  function dropProps(nodeId: string, move: (source: FileSource) => void) {
    return {
      onDragOver(event: DragEvent) {
        if (!source || source.nodeId === nodeId || !event.dataTransfer.types.includes(dragType)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
        highlight(nodeId);
      },
      onDragLeave(event: DragEvent) {
        if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return;
        highlight();
      },
      onDrop(event: DragEvent) {
        if (!source || event.dataTransfer.getData(dragType) !== source.file.id) return;
        event.preventDefault();
        const item = source;
        clear();
        if (item.nodeId !== nodeId) move(item);
      },
    };
  }

  return { dragProps, dropProps };
}
