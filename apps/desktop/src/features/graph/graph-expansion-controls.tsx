import { useId } from "react";
import { Panel } from "@xyflow/react";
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
    <>
      <Panel
        position="center-left"
        role="group"
        aria-label="Expansion depth"
        className="nopan nodrag nowheel flex flex-col items-center gap-2 bg-transparent"
      >
        <label htmlFor={sliderId} className="text-[11px] font-semibold text-foreground">
          Depth
        </label>
        <span className="text-[11px] font-medium text-muted-foreground tabular-nums">
          {view.depth === null ? `Full · ${maxDepth}` : `${view.depth} / ${maxDepth}`}
        </span>
        <div className="relative flex h-44 justify-center">
          <Slider
            id={sliderId}
            orientation="vertical"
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
              className="absolute inset-y-2 left-full ml-2 w-6 text-[10px] leading-none text-muted-foreground tabular-nums"
            >
              {marks.map((mark) => (
                <span
                  key={mark}
                  className="absolute translate-y-1/2"
                  style={{ bottom: `${(mark / sliderMax) * 100}%` }}
                >
                  {maxDepth === 0 && mark === sliderMax ? "Full" : mark}
                </span>
              ))}
            </div>
          )}
        </div>
      </Panel>

      <Panel
        position="bottom-right"
        role="group"
        aria-label="Graph branches"
        className="nopan nodrag nowheel flex flex-col gap-2 bg-transparent text-xs font-medium"
      >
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
      </Panel>
    </>
  );
}
