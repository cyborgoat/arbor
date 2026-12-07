import { useId } from "react";
import { Panel } from "@xyflow/react";
import type { GraphView } from "./graph-visibility";

interface GraphExpansionControlsProps {
  maxDepth: number;
  sliderMax: number;
  view: GraphView;
  onChange: (view: GraphView) => void;
}

export function GraphExpansionControls({ maxDepth, sliderMax, view, onChange }: GraphExpansionControlsProps) {
  const id = useId();
  const sliderValue = view.depth ?? sliderMax;
  const intervals = Math.min(sliderMax, 6);
  const marks = intervals
    ? Array.from({ length: intervals + 1 }, (_, index) => Math.round(index * sliderMax / intervals))
    : [];

  return (
    <Panel
      position="bottom-center"
      role="group"
      aria-label="Graph expansion"
      className="nopan nodrag nowheel flex items-center gap-3 rounded-lg border border-border bg-card px-3 py-2 shadow-sm"
    >
      <div className="w-40 space-y-0.5">
        <div className="flex items-center justify-between gap-2 text-xs">
          <label htmlFor={id} className="font-semibold">Expansion depth</label>
          <span className="shrink-0 text-muted-foreground tabular-nums">
            {view.depth === null ? `Full · ${maxDepth}` : `${view.depth} / ${maxDepth}`}
          </span>
        </div>
        <input
          id={id}
          type="range"
          min={0}
          max={sliderMax}
          step={1}
          value={sliderValue}
          disabled={sliderMax === 0}
          aria-valuetext={view.depth === null ? `Full expansion, depth ${maxDepth}` : `Depth ${view.depth} of ${maxDepth}`}
          onChange={(event) => {
            const depth = event.currentTarget.valueAsNumber;
            onChange({ ...view, depth: depth === sliderMax ? null : depth });
          }}
          className="block h-4 w-full cursor-pointer accent-primary disabled:cursor-default disabled:opacity-50"
        />
        {marks.length > 0 && (
          <div aria-hidden="true" className="relative mx-2 h-3.5 text-[10px] leading-none text-muted-foreground tabular-nums">
            {marks.map((mark) => (
              <span key={mark} className="absolute -translate-x-1/2" style={{ left: `${mark / sliderMax * 100}%` }}>
                {maxDepth === 0 && mark === sliderMax ? "Full" : mark}
              </span>
            ))}
          </div>
        )}
      </div>
      <div className="flex flex-col gap-1.5 border-l border-border pl-3 text-xs font-medium">
        <label className="flex cursor-pointer items-center gap-1.5" title="Questions that depend on the graph center">
          <input
            type="checkbox"
            checked={view.showParents}
            onChange={(event) => onChange({ ...view, showParents: event.currentTarget.checked })}
            className="accent-primary"
          />
          Parents
        </label>
        <label className="flex cursor-pointer items-center gap-1.5" title="Questions the graph center depends on">
          <input
            type="checkbox"
            checked={view.showSubnodes}
            onChange={(event) => onChange({ ...view, showSubnodes: event.currentTarget.checked })}
            className="accent-primary"
          />
          Subnodes
        </label>
      </div>
    </Panel>
  );
}
