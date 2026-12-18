import type { DragEvent } from "react";
import { describe, expect, it, vi } from "vitest";
import { explorerDrag } from "./explorer-drag";

const file = { id: "a", filename: "Note.md", size: 10, mime: "text/plain", createdAt: "", studyGuide: false };

function dragEvent() {
  const data = new Map<string, string>();
  return {
    preventDefault: vi.fn(),
    dataTransfer: {
      clearData: () => data.clear(),
      setData: (type: string, value: string) => data.set(type, value),
      getData: (type: string) => data.get(type),
      get types() { return [...data.keys()]; },
    },
  } as unknown as DragEvent;
}

describe("Explorer drag and drop", () => {
  it("highlights a different folder, moves once and clears the target", () => {
    const highlight = vi.fn();
    const move = vi.fn();
    const drag = explorerDrag(highlight);
    const event = dragEvent();
    const destination = drag.dropProps("second", move);
    drag.dragProps("first", file).onDragStart(event);
    destination.onDragOver(event);
    expect(event.dataTransfer.dropEffect).toBe("move");
    expect(highlight).toHaveBeenCalledWith("second");
    destination.onDrop(event);
    destination.onDrop(event);
    expect(move).toHaveBeenCalledExactlyOnceWith({ nodeId: "first", file });
    expect(highlight).toHaveBeenLastCalledWith();
  });

  it("ignores the original folder, another Explorer and cancelled drags", () => {
    const move = vi.fn();
    const drag = explorerDrag(vi.fn());
    const start = drag.dragProps("first", file);
    const event = dragEvent();
    start.onDragStart(event);
    explorerDrag(vi.fn()).dropProps("second", move).onDrop(event);
    drag.dropProps("first", move).onDrop(event);
    start.onDragStart(event);
    start.onDragEnd();
    drag.dropProps("second", move).onDrop(event);
    expect(move).not.toHaveBeenCalled();
  });
});
