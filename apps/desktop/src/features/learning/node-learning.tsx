import { useId, useState, type ReactNode } from "react";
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
import { Badge, masteryBadgeClass } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Skeleton } from "@/components/ui/skeleton";
import { learning } from "@/lib/learning-ipc";
import type { Assessment, NodeLearning as LearningRecord } from "@/lib/learning.gen";
import { AssessAnswerDialog } from "./assess-answer-dialog";
import {
  nodeAssessmentKey, nodeLearningQuery, useDeleteAssessment,
} from "./queries";
import { masteryFreshness, masteryLabel } from "./mastery";

const rubricLabels = {
  correctness: "Correctness",
  completeness: "Completeness",
  reasoning: "Reasoning",
  application: "Application",
  misconceptions: "Absence of misconceptions",
} as const;

export function NodeLearning({ nodeId, materials }: { nodeId: string; materials?: ReactNode }) {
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

  return <LearningWorkspace nodeId={nodeId} record={record.data} materials={materials} />;
}

function LearningWorkspace({
  nodeId,
  record,
  materials,
}: {
  nodeId: string;
  record: LearningRecord;
  materials?: ReactNode;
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
  const [pendingDelete, setPendingDelete] = useState<Assessment | null>(null);
  const isAssessing = latestAssessment?.status === "pending";
  const runId = (latestAssessment?.variables as { runId: string } | undefined)?.runId;
  const revisionStatus = masteryFreshness(answer.revision, answer.masteryRevision);

  return (
    <div className="space-y-6">
      <section aria-labelledby={`${id}-mastery`} className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <h4 id={`${id}-mastery`} className="text-sm font-semibold text-foreground">
              Mastery
            </h4>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline" className={masteryBadgeClass(answer.masteryLevel)}>
                {masteryLabel(answer.masteryLevel)}
              </Badge>
              <Badge variant="muted" role="status">{revisionStatus}</Badge>
            </div>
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
        {(cancel.error ?? latestAssessment?.error ?? remove.error) && (
          <p role="alert" className="text-xs font-medium text-destructive">
            {(cancel.error ?? latestAssessment?.error ?? remove.error)?.message}
          </p>
        )}
        {assessments.length > 0 ? (
          <div className="space-y-2.5">
            <h5 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
              Progress history
            </h5>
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
        ) : (
          <p className="text-sm text-muted-foreground">No assessments yet. Assess an answer to start your progress history.</p>
        )}
      </section>

      {materials}

      {answer.text.trim() ? (
        <section aria-labelledby={`${id}-answer`} className="space-y-2">
          <h4 id={`${id}-answer`} className="text-sm font-semibold text-foreground">
            Current answer
          </h4>
          <p className="text-xs text-muted-foreground">
            Reference for this topic. Use Assess answer to submit a new attempt.
          </p>
          <blockquote className="rounded-xl border border-border/80 bg-muted/30 px-3.5 py-3 text-sm leading-relaxed whitespace-pre-wrap wrap-anywhere text-foreground/90">
            {answer.text}
          </blockquote>
        </section>
      ) : (
        <p className="text-sm text-muted-foreground">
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
              The recorded mastery for this attempt will be removed. Current mastery falls back to the newest remaining assessment.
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
    <Collapsible open={open} onOpenChange={setOpen} className="overflow-hidden rounded-xl border border-border/85 bg-card">
      <CollapsibleTrigger className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left text-sm font-medium transition-colors hover:bg-muted/55">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline" className={`text-[11px] ${masteryBadgeClass(acceptedLevel)}`}>
            {masteryLabel(acceptedLevel)}
          </Badge>
          {!current && <Badge variant="muted" className="text-[11px]">Stale</Badge>}
        </div>
        <ChevronDown
          className={`size-4 shrink-0 text-muted-foreground transition-transform duration-200 ${open ? "rotate-180" : ""}`}
          aria-hidden="true"
        />
      </CollapsibleTrigger>
      <CollapsibleContent>
        <div className="space-y-3 border-t border-border/75 p-3.5 text-sm">
          {answerText.trim() ? (
            <div className="space-y-1.5">
              <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">Answer at assessment</p>
              <blockquote className="rounded-lg border border-border/70 bg-muted/35 px-3 py-2 text-xs leading-relaxed whitespace-pre-wrap wrap-anywhere text-muted-foreground">
                {answerText}
              </blockquote>
            </div>
          ) : null}
          <p className="leading-relaxed whitespace-pre-wrap wrap-anywhere">{feedback.feedback}</p>
          {feedback.evidence && (
            <blockquote className="rounded-lg border-l-2 border-primary/40 bg-muted/45 px-3 py-2 text-xs leading-relaxed whitespace-pre-wrap wrap-anywhere text-muted-foreground">
              {feedback.evidence}
            </blockquote>
          )}
          <dl className="space-y-1.5 rounded-lg bg-muted/35 p-3 text-xs">
            {Object.entries(rubricLabels).map(([key, label]) => {
              const score = feedback.rubric[key as keyof typeof rubricLabels];
              return (
                <div key={key} className="grid grid-cols-[1fr_4.5rem_2.25rem] items-center gap-2">
                  <dt className="text-foreground/90">{label}</dt>
                  <div className="h-1.5 overflow-hidden rounded-full bg-accent" aria-hidden="true">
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
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] wrap-anywhere text-muted-foreground">
              {date} · Answer rev {assessment.answerRevision} · Rubric v{assessment.rubricVersion} · {assessment.model}
            </p>
            <Button
              size="compact"
              variant="outline"
              className="text-destructive hover:bg-destructive/10 hover:text-destructive"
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
