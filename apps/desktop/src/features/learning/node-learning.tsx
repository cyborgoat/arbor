import { useId, useState } from "react";
import { useMutation, useMutationState, useQuery } from "@tanstack/react-query";
import { ChevronDown, Sparkles } from "lucide-react";
import { Badge, masteryBadgeClass } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { learning } from "@/lib/learning-ipc";
import type { Assessment, NodeLearning as LearningRecord, ReviewAssessmentInput } from "@/lib/learning.gen";
import {
  nodeAnswerKey, nodeAssessmentKey, nodeLearningQuery, useAssessAnswer, useReviewAssessment, useSaveAnswer,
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

  return <AnswerEditor nodeId={nodeId} record={record.data} />;
}

function AnswerEditor({ nodeId, record }: { nodeId: string; record: LearningRecord }) {
  const { answer, assessments } = record;
  const id = useId();
  const latestSave = useMutationState({
    filters: { mutationKey: nodeAnswerKey(nodeId), exact: true },
    select: (mutation) => mutation.state,
  }).at(-1);
  const [draft, setDraft] = useState(() =>
    typeof latestSave?.variables === "string" && latestSave.status !== "success"
      ? latestSave.variables
      : null,
  );
  const latestAssessment = useMutationState({
    filters: { mutationKey: nodeAssessmentKey(nodeId), exact: true },
    select: (mutation) => mutation.state,
  }).at(-1);
  const save = useSaveAnswer(nodeId);
  const assess = useAssessAnswer(nodeId);
  const cancel = useMutation({ mutationFn: learning.cancel });
  const review = useReviewAssessment(nodeId);
  const isSaving = latestSave?.status === "pending";
  const saveError = latestSave?.status === "error" ? latestSave.error : null;
  const isAssessing = latestAssessment?.status === "pending";
  const runId = (latestAssessment?.variables as { runId: string } | undefined)?.runId;
  const revisionStatus = masteryFreshness(answer.revision, answer.masteryRevision);
  const text = draft ?? answer.text;
  const canReview = !isSaving && !saveError && text === answer.text && !review.isPending;

  function saveText(value: string) {
    setDraft(value);
    save.mutate(value);
  }

  return (
    <section aria-labelledby={`${id}-label`} className="space-y-4">
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <Label id={`${id}-label`} htmlFor={id} className="text-sm font-semibold">
            Your answer
          </Label>
          <span role="status" className="text-xs font-medium text-muted-foreground">
            {isSaving ? "Saving…" : latestSave?.status === "success" ? "Saved" : ""}
          </span>
        </div>
        <Textarea
          id={id}
          value={text}
          onChange={(event) => saveText(event.target.value)}
          placeholder="Explain it in your own words…"
          className="min-h-36 resize-y"
          aria-invalid={Boolean(saveError)}
          aria-describedby={saveError ? `${id}-error` : undefined}
        />
        {saveError && (
          <div className="space-y-2">
            <p id={`${id}-error`} role="alert" className="text-xs font-medium text-destructive">{saveError.message}</p>
            <Button variant="outline" size="compact" onClick={() => save.mutate(text)}>Retry save</Button>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/80 bg-muted/35 px-3.5 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline" className={masteryBadgeClass(answer.masteryLevel)}>
            Mastery: {masteryLabel(answer.masteryLevel)}
          </Badge>
          <Badge variant="muted" role="status">{revisionStatus}</Badge>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="compact"
            onClick={() => {
              cancel.reset();
              assess.mutate({ answerRevision: answer.revision, runId: crypto.randomUUID() });
            }}
            disabled={isAssessing || !canReview || !text.trim()}
          >
            <Sparkles className="size-3.5" aria-hidden="true" />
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

      <p className="text-xs text-muted-foreground">
        Assessment sends the saved answer and question to your configured provider.
      </p>

      {(cancel.error ?? latestAssessment?.error ?? review.error) && (
        <p role="alert" className="text-xs font-medium text-destructive">
          {(cancel.error ?? latestAssessment?.error ?? review.error)?.message}
        </p>
      )}

      {assessments.length > 0 && (
        <div className="space-y-2.5 pt-1">
          <h4 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">Feedback history</h4>
          {assessments.map((assessment, index) => (
            <AssessmentDetails
              key={assessment.id}
              assessment={assessment}
              latest={index === 0}
              current={assessment.answerRevision === answer.revision}
              canReview={canReview}
              onReview={review.mutate}
            />
          ))}
        </div>
      )}
    </section>
  );
}

function AssessmentDetails({ assessment, latest, current, canReview, onReview }: {
  assessment: Assessment;
  latest: boolean;
  current: boolean;
  canReview: boolean;
  onReview: (input: ReviewAssessmentInput) => void;
}) {
  const { id, feedback, acceptedLevel } = assessment;
  const [open, setOpen] = useState(latest);
  const [selectedLevel, setSelectedLevel] = useState(feedback.proposedLevel);
  const pending = acceptedLevel === null;
  const date = new Date(assessment.createdAt).toLocaleString();
  const displayLevel = acceptedLevel ?? feedback.proposedLevel;

  return (
    <Collapsible open={open} onOpenChange={setOpen} className="overflow-hidden rounded-xl border border-border/85 bg-card">
      <CollapsibleTrigger className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left text-sm font-medium transition-colors hover:bg-muted/55">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline" className={`text-[11px] ${masteryBadgeClass(displayLevel)}`}>
            {pending ? "Proposed" : "Recorded"}: {masteryLabel(displayLevel)}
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
          <p className="text-[11px] wrap-anywhere text-muted-foreground">
            {date} · Answer rev {assessment.answerRevision} · Rubric v{assessment.rubricVersion} · {assessment.model}
          </p>
          {!pending && acceptedLevel !== feedback.proposedLevel && (
            <p className="text-xs text-muted-foreground">
              Model proposed {masteryLabel(feedback.proposedLevel)}.
            </p>
          )}
          {current && pending && (
            <div className="space-y-2.5 rounded-lg border border-border/80 bg-muted/25 p-3">
              <Label className="text-xs font-semibold">Mastery level to record</Label>
              <div className="flex flex-wrap items-center gap-2">
                <Select
                  value={String(selectedLevel)}
                  onValueChange={(value) => setSelectedLevel(Number(value))}
                  disabled={!canReview}
                >
                  <SelectTrigger className="h-8 min-w-44 flex-1 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {masteryLevels.map((_, index) => (
                      <SelectItem key={index} value={String(index)}>
                        {masteryLabel(index)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button
                  size="compact"
                  disabled={!canReview}
                  onClick={() => onReview({ assessmentId: id, acceptedLevel: selectedLevel })}
                >
                  Record mastery
                </Button>
              </div>
            </div>
          )}
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}
