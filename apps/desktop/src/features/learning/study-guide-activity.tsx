import { useSyncExternalStore } from "react";
import { Activity, CircleAlert, CircleCheck, CircleMinus, LoaderCircle, X } from "lucide-react";
import { Button, IconButton } from "@/components/ui/button";
import { Popover, PopoverClose, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { Node } from "@/lib/graph.gen";
import { useStudyGuide } from "./study-guide-action";
import {
  clearStudyGuideHistory, getStudyGuideHistory, getStudyGuidePendingSnapshot, subscribeStudyGuidePending,
  type FinishedStudyGuide, type PendingStudyGuide,
} from "./study-guide-pending";

export function StudyGuideActivity({ projectId, nodes }: { projectId: string; nodes: Node[] }) {
  const pending = useSyncExternalStore(subscribeStudyGuidePending, getStudyGuidePendingSnapshot);
  const recent = useSyncExternalStore(subscribeStudyGuidePending, () => getStudyGuideHistory(projectId));
  const active = [...pending.values()].filter((run) => run.projectId === projectId);
  if (!active.length && !recent.length) return null;
  const Icon = active.length ? LoaderCircle : Activity;

  return (
    <Popover>
      <PopoverTrigger asChild>
        <IconButton className="relative" label={`Study guide activity, ${active.length} running`}>
          <Icon className={active.length ? "size-4 motion-safe:animate-spin" : "size-4"} aria-hidden="true" />
          {active.length > 0 && (
            <span className="absolute -top-0.5 -right-0.5 min-w-3.5 rounded-full bg-primary px-0.5 text-[10px] leading-3.5 text-primary-foreground">
              {active.length}
            </span>
          )}
        </IconButton>
      </PopoverTrigger>
      <PopoverContent align="end" aria-label="Study guide activity" className="flex w-96 flex-col overflow-hidden">
        <div className="flex items-center gap-2 border-b border-divider px-4 py-2.5">
          <h2 className="flex-1 text-sm font-semibold">Study guide activity</h2>
          <span role="status" className="text-xs text-muted-foreground">{active.length} running</span>
          <PopoverClose asChild>
            <Button variant="ghost" size="icon-sm" aria-label="Close activity">
              <X className="size-4" aria-hidden="true" />
            </Button>
          </PopoverClose>
        </div>
        <div className="max-h-[55dvh] overflow-y-auto overscroll-contain">
          {active.map((run) => <ActivityRow key={run.runId} run={run} question={run.question} />)}
          {recent.length > 0 && (
            <>
              <h3 className="bg-muted/80 px-4 py-2 text-xs font-medium text-muted-foreground">Recent</h3>
              {recent.map((run) => (
                <ActivityRow key={run.runId} run={run} question={nodes.find((n) => n.id === run.nodeId)?.question} />
              ))}
            </>
          )}
        </div>
        {recent.length > 0 && (
          <div className="flex justify-end border-t border-divider px-2 py-1">
            <Button variant="ghost" size="compact" onClick={() => clearStudyGuideHistory(projectId)}>
              Clear finished
            </Button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}

function ActivityRow({ run, question }: { run: PendingStudyGuide | FinishedStudyGuide; question?: string }) {
  const { pending, loading, guide, error, activate, cancel, confirmation } = useStudyGuide({
    projectId: run.projectId, nodeId: run.nodeId, question: question ?? run.question,
  });
  const outcome = "outcome" in run ? run.outcome : "running";
  const Icon = {
    running: LoaderCircle, ready: CircleCheck, failed: CircleAlert, cancelled: CircleMinus,
  }[outcome];
  const color = {
    running: "motion-safe:animate-spin", ready: "text-emerald-700",
    failed: "text-destructive", cancelled: "text-muted-foreground",
  }[outcome];
  const unavailable = !question || ("fileId" in run && !loading && !error && run.fileId !== guide?.id);
  const status = "status" in run ? run.status
    : unavailable ? "No longer in this project"
    : run.outcome === "failed" ? run.message
    : run.outcome === "cancelled" ? "Cancelled" : "Study guide ready";
  const action = "status" in run ? "Cancel"
    : unavailable || pending || loading ? null
    : error ? "Reload" : run.outcome === "ready" ? "Open" : !guide ? "Retry" : null;

  return (
    <div className="flex items-start gap-2.5 px-4 py-3">
      <Icon className={`mt-0.5 size-4 shrink-0 ${color}`} aria-hidden="true" />
      <div className="min-w-0 flex-1 space-y-0.5">
        <p className="line-clamp-2 text-[13px] leading-5 font-medium wrap-anywhere" title={run.question}>
          {run.question}
        </p>
        <p className="text-xs leading-4.5 wrap-anywhere text-muted-foreground">{status}</p>
      </div>
      {action && (
        <Button
          variant="outline"
          size="compact"
          className="self-center text-xs"
          disabled={status === "Cancelling…"}
          aria-label={`${action} study guide for ${run.question}`}
          onClick={action === "Cancel" ? cancel : activate}
        >
          {action}
        </Button>
      )}
      {confirmation}
    </div>
  );
}
