import { ChevronRight, CircleHelp, X } from "lucide-react";
import { Badge, masteryBadgeClass } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogClose, DialogContent, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import { masteryLevels, progressThreshold, projectProgress } from "./mastery";

const helpLabel = "What do the mastery levels mean?";

export function MasteryHelp({ currentLevel }: { currentLevel?: number }) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          size={currentLevel === undefined ? "compact" : "icon-sm"}
          aria-label={helpLabel}
          title={helpLabel}
          className="hover:bg-card"
        >
          <CircleHelp className="size-4" aria-hidden="true" />
          {currentLevel === undefined && "Mastery levels"}
        </Button>
      </DialogTrigger>
      <MasteryGuide currentLevel={currentLevel} />
    </Dialog>
  );
}

type ProgressSummary = ReturnType<typeof projectProgress>;

function ProgressSummaryBar({ progress, interactive }: { progress: ProgressSummary; interactive?: boolean }) {
  return (
    <div className="space-y-1.5 text-xs tabular-nums">
      <div className="flex items-center justify-between gap-2 font-medium">
        <span>Learning progress</span>
        <span className="flex items-center gap-1">
          {progress.percent}%
          {interactive && <ChevronRight className="size-3.5 text-muted-foreground" aria-hidden="true" />}
        </span>
      </div>
      <Progress className="h-1.5" value={progress.percent} aria-label="Learning progress" />
      <p className="text-muted-foreground">{progress.completed} of {progress.total} at Applied or above</p>
    </div>
  );
}

export function ProjectProgress({ nodes }: { nodes: readonly { masteryLevel: number }[] }) {
  const progress = projectProgress(nodes);
  return (
    <Dialog>
      <div className="relative rounded-lg px-2 py-2 hover:bg-sidebar-accent">
        <ProgressSummaryBar progress={progress} interactive />
        <DialogTrigger asChild>
          <button
            type="button"
            aria-label="View learning progress by mastery level"
            className="absolute inset-0 cursor-pointer rounded-lg focus-visible:outline-2 focus-visible:outline-ring"
          />
        </DialogTrigger>
      </div>
      <MasteryGuide progress={progress} />
    </Dialog>
  );
}

function MasteryGuide({ currentLevel, progress }: { currentLevel?: number; progress?: ProgressSummary }) {
  return (
    <DialogContent className="max-w-lg">
      <DialogHeader className="flex-row items-center justify-between">
        <DialogTitle>{progress ? "Project progress" : "Mastery levels"}</DialogTitle>
        <DialogClose asChild>
          <Button variant="ghost" size="icon-sm" aria-label="Close mastery guide">
            <X className="size-4" aria-hidden="true" />
          </Button>
        </DialogClose>
      </DialogHeader>
      <div className="min-h-0 overflow-y-auto overscroll-contain px-5 py-4 text-sm">
        {progress && <div className="mb-4"><ProgressSummaryBar progress={progress} /></div>}
        {!progress && <p>Mastery reflects what you can show in your answers. Reading a study guide alone won’t change your level.</p>}
        <p className="mt-1">
          Levels {progressThreshold} (Applied) and 4 (Transferred) count toward project progress, including levels you set manually.
        </p>
        <ol start={0} className="my-4 space-y-3.5">
          {masteryLevels.map(({ name, description }, level) => (
            <li key={name} className="flex items-start gap-3">
              <Badge variant="outline" className={`size-7 p-0 text-sm ${masteryBadgeClass(level)}`}>
                {level}
              </Badge>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 font-medium">
                  {name}
                  {level === currentLevel && <Badge>Your level</Badge>}
                </div>
                <p className="mt-0.5 text-muted-foreground">{description}</p>
              </div>
              {progress && (
                <span className="pt-0.5 font-semibold tabular-nums">
                  {progress.counts[level]}<span className="sr-only"> topics</span>
                </span>
              )}
            </li>
          ))}
        </ol>
        <p className="border-t border-divider pt-3 text-[13px] leading-5 text-muted-foreground">
          Arbor uses your highest recorded assessment for each topic. If you choose a level manually,
          select <strong className="font-medium text-foreground">Reset</strong> to return to that assessment.
        </p>
      </div>
    </DialogContent>
  );
}
