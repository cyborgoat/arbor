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

  return (
    <Panel
      position="top-left"
      role="group"
      aria-label="Graph filters"
      className="nopan nodrag nowheel flex max-w-[calc(100%-2rem)] flex-wrap items-center gap-x-4 gap-y-3 rounded-xl bg-card/95 px-3.5 py-2.5 text-xs font-medium shadow-[0_2px_12px_rgb(0_0_0/0.1)] backdrop-blur-md"
    >
      <div className="flex items-center gap-2">
        <label htmlFor={sliderId}>Depth</label>
        <Slider
          id={sliderId}
          className="mx-1 w-20"
          min={0}
          max={Math.max(sliderMax, 1)}
          value={[sliderMax === 0 ? 0 : sliderValue]}
          disabled={sliderMax === 0}
          aria-label="Expansion depth"
          aria-valuetext={view.depth === null ? `Full expansion, depth ${maxDepth}` : `Depth ${view.depth} of ${maxDepth}`}
          onValueChange={([depth]) => {
            if (depth !== undefined) onChange({ ...view, depth: depth === sliderMax ? null : depth });
          }}
        />
        <span className="text-muted-foreground tabular-nums">
          {view.depth === null ? "Full" : `${view.depth} / ${maxDepth}`}
        </span>
      </div>
      <Tooltip>
        <TooltipTrigger asChild>
          <div className="flex items-center justify-between gap-2.5">
            <label htmlFor={parentsId} className="cursor-pointer text-foreground/90 select-none">
              Dependents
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
              Prerequisites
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
  );
}
