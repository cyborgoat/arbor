import { useId, useState } from "react";
import { useMutation, useMutationState, useQuery } from "@tanstack/react-query";
import { ChevronDown, CirclePlay, Trash2 } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { masteryBadgeClass } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { learning } from "@/lib/learning-ipc";
import type { Assessment, NodeLearning as LearningRecord } from "@/lib/learning.gen";
import { AssessAnswerDialog } from "./assess-answer-dialog";
import {
  nodeAssessmentKey, nodeLearningQuery, useDeleteAssessment, useSetManualMastery,
} from "./queries";
import { masteryFreshness, masteryLabel, masteryLevels } from "./mastery";

const rubricLabels = {
  correctness: "Correctness",
  completeness: "Completeness",
  reasoning: "Reasoning",
  application: "Application",
  misconceptions: "Absence of misconceptions",
} as const;

export function NodeLearning({ nodeId }: { nodeId: string }) {
  const record = useQuery(nodeLearningQuery(nodeId));
  if (!record.data) {
    return record.error ? (
      <div className="space-y-2.5 rounded-xl border border-destructive/20 bg-destructive/5 p-3.5">
        <p role="alert" className="text-sm text-destructive">{record.error.message}</p>
        <Button variant="outline" size="compact" onClick={() => void record.refetch()}>
          Retry loading answer
        </Button>
      </div>
    ) : (
      <div role="status" aria-label="Loading answer" className="space-y-3">
        <Skeleton className="h-4 w-28" />
        <Skeleton className="h-32 w-full rounded-xl" />
      </div>
    );
  }

  return <LearningWorkspace nodeId={nodeId} record={record.data} />;
}

function LearningWorkspace({
  nodeId,
  record,
}: {
  nodeId: string;
  record: LearningRecord;
}) {
  const { answer, assessments } = record;
  const id = useId();
  const [assessOpen, setAssessOpen] = useState(false);
  const latestAssessment = useMutationState({
    filters: { mutationKey: nodeAssessmentKey(nodeId), exact: true },
    select: (mutation) => mutation.state,
  }).at(-1);
  const cancel = useMutation({ mutationFn: learning.cancel });
  const remove = useDeleteAssessment(nodeId);
  const setManualMastery = useSetManualMastery(nodeId);
  const [pendingDelete, setPendingDelete] = useState<Assessment | null>(null);
  const isAssessing = latestAssessment?.status === "pending";
  const runId = (latestAssessment?.variables as { runId: string } | undefined)?.runId;
  const revisionStatus = masteryFreshness(answer.revision, answer.masteryRevision);
  const isManualMastery = answer.manualMasteryLevel !== null;

  return (
    <div className="space-y-6">
      <section aria-labelledby={`${id}-mastery`} className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1.5">
            <h4 id={`${id}-mastery`} className="sr-only">
              Mastery
            </h4>
            <div className="flex flex-wrap items-center gap-2">
              <Select
                value={String(answer.masteryLevel)}
                disabled={setManualMastery.isPending}
                onValueChange={(value) => setManualMastery.mutate(Number(value))}
              >
                <SelectTrigger
                  id={`${id}-mastery-select`}
                  aria-label="Mastery level"
                  className={`h-8 w-44 text-xs font-medium ${masteryBadgeClass(answer.masteryLevel)}`}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {masteryLevels.map((name, level) => (
                    <SelectItem key={name} value={String(level)} className="text-xs">
                      <span className="inline-flex items-center gap-2">
                        <span
                          className="size-2 shrink-0 rounded-full"
                          style={{ backgroundColor: `var(--mastery-${level}-accent)` }}
                          aria-hidden="true"
                        />
                        {level} · {name}
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {isManualMastery && (
                <Button
                  type="button"
                  size="compact"
                  variant="ghost"
                  disabled={setManualMastery.isPending}
                  onClick={() => setManualMastery.mutate(null)}
                >
                  Reset
                </Button>
              )}
            </div>
            <p role="status" className="text-xs text-muted-foreground">
              {revisionStatus}
              {isManualMastery && ` · Manual (assessed: ${masteryLabel(answer.assessedMasteryLevel)})`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="compact"
              onClick={() => {
                cancel.reset();
                setAssessOpen(true);
              }}
              disabled={isAssessing}
            >
              <CirclePlay className="size-3.5" aria-hidden="true" />
              {isAssessing ? "Assessing…" : "Assess answer"}
            </Button>
            {isAssessing && runId && (
              <Button
                size="compact"
                variant="outline"
                disabled={cancel.isPending || cancel.isSuccess}
                onClick={() => cancel.mutate(runId)}
              >
                {cancel.isSuccess ? "Cancelling…" : "Cancel"}
              </Button>
            )}
          </div>
        </div>
        {(cancel.error ?? latestAssessment?.error ?? remove.error ?? setManualMastery.error) && (
          <p role="alert" className="text-xs font-medium text-destructive">
            {(cancel.error ?? latestAssessment?.error ?? remove.error ?? setManualMastery.error)?.message}
          </p>
        )}
        {assessments.length > 0 ? (
          <div className="space-y-2 pt-1">
            <h5 className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
              Progress history
            </h5>
            <div className="divide-y divide-border/65 border-t border-border/65">
              {assessments.map((assessment, index) => (
                <AssessmentDetails
                  key={assessment.id}
                  assessment={assessment}
                  latest={index === 0}
                  current={assessment.answerRevision === answer.revision}
                  deleting={remove.isPending && remove.variables === assessment.id}
                  onDelete={() => setPendingDelete(assessment)}
                />
              ))}
            </div>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">No assessments yet. Assess an answer to start your progress history.</p>
        )}
      </section>

      {answer.text.trim() ? (
        <section aria-labelledby={`${id}-answer`} className="space-y-2 border-t border-border/65 pt-5">
          <div className="space-y-0.5">
            <h4 id={`${id}-answer`} className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
              Current answer
            </h4>
            <p className="text-xs text-muted-foreground">
              Reference for this topic. Use Assess answer to submit a new attempt.
            </p>
          </div>
          <blockquote className="rounded-lg bg-muted/35 px-3.5 py-3 text-sm leading-relaxed whitespace-pre-wrap wrap-anywhere text-foreground/90">
            {answer.text}
          </blockquote>
        </section>
      ) : (
        <p className="border-t border-border/65 pt-5 text-sm text-muted-foreground">
          No answer saved yet. Assess answer to write or attach one.
        </p>
      )}

      {assessOpen && (
        <AssessAnswerDialog
          nodeId={nodeId}
          initialText={answer.text}
          open={assessOpen}
          assessing={isAssessing}
          onOpenChange={setAssessOpen}
        />
      )}

      <AlertDialog open={Boolean(pendingDelete)} onOpenChange={(open) => { if (!open) setPendingDelete(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this assessment?</AlertDialogTitle>
            <AlertDialogDescription>
              The recorded mastery for this attempt will be removed. Current mastery falls back to the highest remaining assessment.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className={buttonVariants({ variant: "destructive" })}
              onClick={() => {
                if (!pendingDelete) return;
                remove.mutate(pendingDelete.id);
                setPendingDelete(null);
              }}
            >
              Delete assessment
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function AssessmentDetails({
  assessment,
  latest,
  current,
  deleting,
  onDelete,
}: {
  assessment: Assessment;
  latest: boolean;
  current: boolean;
  deleting: boolean;
  onDelete: () => void;
}) {
  const { feedback, acceptedLevel, answerText } = assessment;
  const [open, setOpen] = useState(latest);
  const date = new Date(assessment.createdAt).toLocaleString();

  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <CollapsibleTrigger className="flex w-full items-center justify-between gap-2 py-2.5 text-left text-sm font-medium transition-colors hover:text-primary">
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span
            className="size-2 shrink-0 rounded-full"
            style={{ backgroundColor: `var(--mastery-${acceptedLevel}-accent)` }}
            aria-hidden="true"
          />
          <span className="font-medium text-foreground">{masteryLabel(acceptedLevel)}</span>
          {!current && (
            <>
              <span className="text-muted-foreground" aria-hidden="true">·</span>
              <span className="font-normal text-muted-foreground">Stale</span>
            </>
          )}
          <span className="text-muted-foreground" aria-hidden="true">·</span>
          <span className="font-normal text-muted-foreground">{date}</span>
        </div>
        <ChevronDown
          className={`size-4 shrink-0 text-muted-foreground transition-transform duration-200 ${open ? "rotate-180" : ""}`}
          aria-hidden="true"
        />
      </CollapsibleTrigger>
      <CollapsibleContent>
        <div className="space-y-3 pb-4 text-sm">
          {answerText.trim() ? (
            <div className="space-y-1">
              <p className="text-[11px] font-medium text-muted-foreground">Answer at assessment</p>
              <blockquote className="rounded-lg bg-muted/40 px-3 py-2 text-xs leading-relaxed whitespace-pre-wrap wrap-anywhere text-muted-foreground">
                {answerText}
              </blockquote>
            </div>
          ) : null}
          <p className="leading-relaxed whitespace-pre-wrap wrap-anywhere">{feedback.feedback}</p>
          {feedback.evidence && (
            <blockquote className="border-l-2 border-primary/35 pl-3 text-xs leading-relaxed whitespace-pre-wrap wrap-anywhere text-muted-foreground">
              {feedback.evidence}
            </blockquote>
          )}
          <dl className="space-y-1.5 py-1 text-xs">
            {Object.entries(rubricLabels).map(([key, label]) => {
              const score = feedback.rubric[key as keyof typeof rubricLabels];
              return (
                <div key={key} className="grid grid-cols-[1fr_4.5rem_2.25rem] items-center gap-2">
                  <dt className="text-foreground/85">{label}</dt>
                  <div className="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                    <div
                      className="h-full rounded-full bg-primary transition-[width] duration-300"
                      style={{ width: `${(score / 3) * 100}%` }}
                    />
                  </div>
                  <dd className="text-right font-medium text-muted-foreground tabular-nums">{score} / 3</dd>
                </div>
              );
            })}
          </dl>
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <p className="text-[11px] wrap-anywhere text-muted-foreground">
              Answer rev {assessment.answerRevision} · Rubric v{assessment.rubricVersion} · {assessment.model}
            </p>
            <Button
              size="compact"
              variant="ghost"
              className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
              disabled={deleting}
              onClick={onDelete}
            >
              <Trash2 className="size-3.5" aria-hidden="true" />
              {deleting ? "Deleting…" : "Delete"}
            </Button>
          </div>
          {acceptedLevel !== feedback.proposedLevel && (
            <p className="text-xs text-muted-foreground">
              Model proposed {masteryLabel(feedback.proposedLevel)}.
            </p>
          )}
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}
