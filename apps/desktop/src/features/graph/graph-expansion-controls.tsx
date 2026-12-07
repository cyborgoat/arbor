import { useId } from "react";
import { Panel } from "@xyflow/react";
import { Separator } from "@/components/ui/separator";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { GraphView } from "./graph-visibility";

interface GraphExpansionControlsProps {
  maxDepth: number;
  sliderMax: number;
  view: GraphView;
  onChange: (view: GraphView) => void;
}

export function GraphExpansionControls({ maxDepth, sliderMax, view, onChange }: GraphExpansionControlsProps) {
  const sliderId = useId();
  const parentsId = useId();
  const subnodesId = useId();
  const sliderValue = view.depth ?? sliderMax;
  const intervals = Math.min(sliderMax, 6);
  const marks = intervals
    ? Array.from({ length: intervals + 1 }, (_, index) => Math.round((index * sliderMax) / intervals))
    : [];

  return (
    <Panel
      position="bottom-center"
      role="group"
      aria-label="Graph expansion"
      className="nopan nodrag nowheel flex items-center gap-4 rounded-xl border border-border/85 bg-card/92 px-4 py-2.5 shadow-md backdrop-blur-md"
    >
      <div className="w-44 space-y-1.5">
        <div className="flex items-center justify-between gap-2 text-xs">
          <label htmlFor={sliderId} className="font-semibold text-foreground">
            Expansion depth
          </label>
          <span className="shrink-0 font-medium text-muted-foreground tabular-nums">
            {view.depth === null ? `Full · ${maxDepth}` : `${view.depth} / ${maxDepth}`}
          </span>
        </div>
        <Slider
          id={sliderId}
          min={0}
          max={Math.max(sliderMax, 1)}
          step={1}
          value={[sliderMax === 0 ? 0 : sliderValue]}
          disabled={sliderMax === 0}
          aria-label="Expansion depth"
          aria-valuetext={
            view.depth === null ? `Full expansion, depth ${maxDepth}` : `Depth ${view.depth} of ${maxDepth}`
          }
          onValueChange={([depth]) => {
            if (depth === undefined) return;
            onChange({ ...view, depth: depth === sliderMax ? null : depth });
          }}
        />
        {marks.length > 0 && (
          <div
            aria-hidden="true"
            className="relative mx-1.5 h-3 text-[10px] leading-none text-muted-foreground tabular-nums"
          >
            {marks.map((mark) => (
              <span
                key={mark}
                className="absolute -translate-x-1/2"
                style={{ left: `${(mark / sliderMax) * 100}%` }}
              >
                {maxDepth === 0 && mark === sliderMax ? "Full" : mark}
              </span>
            ))}
          </div>
        )}
      </div>

      <Separator orientation="vertical" className="h-9" />

      <div className="flex flex-col gap-2 text-xs font-medium">
        <Tooltip>
          <TooltipTrigger asChild>
            <div className="flex items-center justify-between gap-2.5">
              <label htmlFor={parentsId} className="cursor-pointer text-foreground/90 select-none">
                Parents
              </label>
              <Switch
                id={parentsId}
                size="sm"
                checked={view.showParents}
                onCheckedChange={(checked) => onChange({ ...view, showParents: checked })}
              />
            </div>
          </TooltipTrigger>
          <TooltipContent side="top">Questions that depend on the graph center</TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger asChild>
            <div className="flex items-center justify-between gap-2.5">
              <label htmlFor={subnodesId} className="cursor-pointer text-foreground/90 select-none">
                Subnodes
              </label>
              <Switch
                id={subnodesId}
                size="sm"
                checked={view.showSubnodes}
                onCheckedChange={(checked) => onChange({ ...view, showSubnodes: checked })}
              />
            </div>
          </TooltipTrigger>
          <TooltipContent side="top">Questions the graph center depends on</TooltipContent>
        </Tooltip>
      </div>
    </Panel>
  );
}
