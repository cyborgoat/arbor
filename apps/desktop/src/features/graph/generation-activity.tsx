import { useSyncExternalStore, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { Activity, CircleAlert, CircleCheck, CircleMinus, ClipboardList, LoaderCircle, X } from "lucide-react";
import { Button, IconButton } from "@/components/ui/button";
import { Popover, PopoverClose, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { clearGenerationHistory, useGenerationHistory, type FinishedGeneration } from "@/features/learning/generation-history";
import { useStudyGuide } from "@/features/learning/study-guide-action";
import {
  getStudyGuidePendingSnapshot, subscribeStudyGuidePending, type PendingStudyGuide,
} from "@/features/learning/study-guide-pending";
import type { Node } from "@/lib/graph.gen";
import { cancelQuestions, findReview, findRunning, useQuestionTasks } from "./question-generation";

interface ActivityProps {
  projectId: string;
  nodes: Node[];
  onQuestions: (nodeId: string) => void;
}

export function GenerationActivity({ projectId, nodes, onQuestions }: ActivityProps) {
  const pending = useSyncExternalStore(subscribeStudyGuidePending, getStudyGuidePendingSnapshot);
  const guides = [...pending.values()].filter((run) => run.projectId === projectId);
  const tasks = useQuestionTasks();
  const running = tasks.running.filter((run) => run.projectId === projectId && !run.removed);
  const reviews = tasks.reviews.filter((run) => run.projectId === projectId);
  const recent = useGenerationHistory(projectId);
  const count = guides.length + running.length;
  const Icon = count ? LoaderCircle : reviews.length ? ClipboardList : Activity;
  const label = `Activity, ${count} running${reviews.length ? `, ${reviews.length} to review` : ""}`;

  return (
    <Popover>
      <PopoverTrigger asChild>
        <IconButton className="relative" label={label}>
          <Icon className={count ? "size-4 motion-safe:animate-spin" : "size-4"} aria-hidden="true" />
          {(count > 0 || reviews.length > 0) && (
            <span className="absolute -top-0.5 -right-0.5 min-w-3.5 rounded-full bg-primary px-0.5 text-[10px] leading-3.5 text-primary-foreground">
              {count || reviews.length}
            </span>
          )}
        </IconButton>
      </PopoverTrigger>
      <PopoverContent align="end" aria-label="Activity" className="flex w-96 flex-col overflow-hidden">
        <div className="flex items-center gap-2 border-b border-divider px-4 py-2.5">
          <h2 className="flex-1 text-sm font-semibold">Activity</h2>
          <span role="status" className="text-xs text-muted-foreground">{count} running</span>
          <PopoverClose asChild>
            <Button variant="ghost" size="icon-sm" aria-label="Close activity">
              <X className="size-4" aria-hidden="true" />
            </Button>
          </PopoverClose>
        </div>
        <div className="max-h-[55dvh] overflow-y-auto overscroll-contain">
          {!count && !reviews.length && !recent.length && (
            <p className="px-4 py-5 text-sm text-muted-foreground">Study guides and question requests will appear here.</p>
          )}
          {count > 0 && (
            <p className="bg-muted/80 px-4 py-2 text-xs leading-5 text-muted-foreground">
              You can close this panel. Arbor will notify you when each task finishes.
            </p>
          )}
          {running.map((run) => (
            <ActivityRow key={run.runId} kind="Questions" question={run.question} state="running"
              status={run.cancelling ? "Cancelling…" : "Generating…"}>
              <TaskButton action="Cancel" subject={`questions for ${run.question}`} disabled={run.cancelling}
                onClick={() => void cancelQuestions(run.runId)} />
            </ActivityRow>
          ))}
          {guides.map((run) => <GuideRow key={run.runId} run={run} question={run.question} />)}
          {reviews.length > 0 && <SectionTitle>Ready to review</SectionTitle>}
          {reviews.map((run) => (
            <ActivityRow key={run.runId} kind="Questions" question={run.question} state="review"
              status={`${run.drafts.length} ${run.drafts.length === 1 ? "suggestion" : "suggestions"}`}>
              <TaskButton action="Review" subject={`questions for ${run.question}`} close
                onClick={() => onQuestions(run.nodeId)} />
            </ActivityRow>
          ))}
          {recent.length > 0 && <SectionTitle>Recent</SectionTitle>}
          {recent.map((run) => {
            const node = nodes.find((entry) => entry.id === run.nodeId);
            if (run.kind === "guide") return <GuideRow key={run.runId} run={run} question={node?.question} />;
            const retry = node && !findRunning(tasks, projectId, run.nodeId) && !findReview(tasks, projectId, run.nodeId)
              && (run.outcome === "failed" || run.outcome === "cancelled");
            const status = !node ? "No longer in this project"
              : run.outcome === "added" ? `${run.count} ${run.count === 1 ? "prerequisite" : "prerequisites"} added`
              : run.outcome === "failed" ? run.message : run.outcome === "discarded" ? "Discarded" : "Cancelled";
            return (
              <ActivityRow
                key={run.runId}
                kind="Questions"
                question={run.question}
                state={run.outcome}
                status={status}
                needsSettings={Boolean(node && run.outcome === "failed" && run.needsSettings)}
              >
                {retry && (
                  <TaskButton action="Retry" subject={`questions for ${run.question}`} close
                    onClick={() => onQuestions(run.nodeId)} />
                )}
              </ActivityRow>
            );
          })}
        </div>
        {recent.length > 0 && (
          <div className="flex justify-end border-t border-divider px-2 py-1">
            <Button variant="ghost" size="compact" onClick={() => clearGenerationHistory(projectId)}>
              Clear finished
            </Button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}

function SectionTitle({ children }: { children: string }) {
  return <h3 className="bg-muted/80 px-4 py-2 text-xs font-medium text-muted-foreground">{children}</h3>;
}

function GuideRow({ run, question }: {
  run: PendingStudyGuide | Extract<FinishedGeneration, { kind: "guide" }>;
  question?: string;
}) {
  const { pending, loading, guide, error, activate, cancel, confirmation } = useStudyGuide({
    projectId: run.projectId, nodeId: run.nodeId, question: question ?? run.question,
  });
  const unavailable = !question || ("fileId" in run && !loading && !error && run.fileId !== guide?.id);
  const status = "status" in run ? run.status
    : unavailable ? "No longer in this project"
    : run.outcome === "failed" ? run.message
    : run.outcome === "cancelled" ? "Cancelled" : "Saved in Materials";
  const action = "status" in run ? "Cancel"
    : unavailable || pending || loading ? null
    : error ? "Reload" : run.outcome === "ready" ? "Open" : !guide ? "Retry" : null;
  return (
    <ActivityRow
      kind="Study guide"
      question={run.question}
      state={"outcome" in run ? run.outcome : "running"}
      status={status === "Generating study guide…" ? "Generating…" : status}
      needsSettings={!unavailable && "needsSettings" in run && run.needsSettings}
    >
      {action && (
        <TaskButton action={action} subject={`study guide for ${run.question}`}
          disabled={status === "Cancelling…"} onClick={action === "Cancel" ? cancel : activate} />
      )}
      {confirmation}
    </ActivityRow>
  );
}

function TaskButton({ action, subject, close, disabled, onClick }: {
  action: string; subject: string; close?: boolean; disabled?: boolean; onClick: () => void;
}) {
  const button = (
    <Button variant="outline" size="compact" className="min-w-16 self-center text-xs" disabled={disabled}
      aria-label={`${action} ${subject}`} onClick={onClick}>
      {action}
    </Button>
  );
  return close ? <PopoverClose asChild>{button}</PopoverClose> : button;
}

function ActivityRow({ kind, question, state, status, needsSettings, children }: {
  kind: "Study guide" | "Questions";
  question: string;
  state: FinishedGeneration["outcome"] | "running" | "review";
  status: string;
  needsSettings?: boolean;
  children: ReactNode;
}) {
  const Icon = {
    running: LoaderCircle, review: ClipboardList, ready: CircleCheck, added: CircleCheck,
    failed: CircleAlert, cancelled: CircleMinus, discarded: CircleMinus,
  }[state];
  const color = {
    running: "motion-safe:animate-spin", review: "text-primary", ready: "text-emerald-700",
    added: "text-emerald-700", failed: "text-destructive", cancelled: "text-muted-foreground", discarded: "text-muted-foreground",
  }[state];
  return (
    <div className="flex items-start gap-2.5 px-4 py-3">
      <Icon className={`mt-0.5 size-4 shrink-0 ${color}`} aria-hidden="true" />
      <div className="min-w-0 flex-1 space-y-0.5">
        <p className="line-clamp-2 text-[13px] leading-5 font-medium wrap-anywhere" title={question}>{question}</p>
        <p className="text-xs leading-4.5 wrap-anywhere text-muted-foreground">
          <span className="font-medium">{kind}</span> · {status}
          {needsSettings && <Link className="ml-1 underline" to="/settings">Provider settings</Link>}
        </p>
      </div>
      {children}
    </div>
  );
}
