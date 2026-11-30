import type { KeyboardEvent, PointerEvent } from "react";

const MIN_WIDTH = 220;
const MAX_WIDTH = 560;

export function PanelResizeHandle({ width, onResize }: { width: number; onResize: (width: number) => void }) {
  function resize(handle: HTMLDivElement, newWidth: number) {
    const available = handle.parentElement?.clientWidth ?? MAX_WIDTH;
    const maximum = Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, Math.floor(available * 0.68)));
    onResize(Math.min(maximum, Math.max(MIN_WIDTH, Math.round(newWidth))));
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const handle = event.currentTarget;
    const panel = handle.nextElementSibling;
    const currentWidth = panel?.getBoundingClientRect().width ?? width;
    const widths: Record<string, number> = {
      ArrowLeft: currentWidth + 24,
      ArrowRight: currentWidth - 24,
      Home: MIN_WIDTH,
      End: MAX_WIDTH,
    };
    if (!Object.hasOwn(widths, event.key)) return;
    event.preventDefault();
    resize(handle, widths[event.key]);
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    const handle = event.currentTarget;
    if (!handle.hasPointerCapture(event.pointerId)) return;
    const right = handle.parentElement?.getBoundingClientRect().right;
    if (right !== undefined) resize(handle, right - event.clientX);
  }

  return (
    <div
      role="separator"
      tabIndex={0}
      aria-label="Node details width"
      aria-orientation="vertical"
      aria-controls="node-details"
      aria-valuemin={MIN_WIDTH}
      aria-valuemax={MAX_WIDTH}
      aria-valuenow={width}
      onKeyDown={onKeyDown}
      onPointerDown={(event) => {
        if (event.button === 0) event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={onPointerMove}
      className="w-2 shrink-0 cursor-col-resize touch-none border-x border-border bg-muted hover:bg-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
    />
  );
}
