import { useId, useState } from "react";
import { useMutation, useMutationState, useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { learning } from "@/lib/learning-ipc";
import type { Assessment, NodeLearning as LearningRecord, ReviewAssessmentInput } from "@/lib/learning.gen";
import {
  nodeAnswerKey, nodeAssessmentKey, nodeLearningQuery, useAssessAnswer, useReviewAssessment, useSaveAnswer,
} from "./queries";

const levels = ["Unexplored", "Recognized", "Understood", "Applied", "Transferred"];
const levelLabel = (level: number) => `${level} · ${levels[level]}`;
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
      <div className="space-y-2">
        <p role="alert" className="text-sm text-destructive">{record.error.message}</p>
        <Button variant="outline" onClick={() => void record.refetch()}>Retry loading answer</Button>
      </div>
    ) : <p role="status" className="text-sm text-muted-foreground">Loading answer…</p>;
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
  const revisionStatus = answer.masteryRevision === null
    ? "Unassessed"
    : answer.masteryRevision === answer.revision ? "Current" : "Assessment stale";
  const text = draft ?? answer.text;
  const canReview = !isSaving && !saveError && text === answer.text && !review.isPending;

  function saveText(value: string) {
    setDraft(value);
    save.mutate(value);
  }

  return (
    <section aria-labelledby={`${id}-label`} className="space-y-3 border-y border-border py-4">
      <div className="flex items-center justify-between gap-2">
        <label id={`${id}-label`} htmlFor={id} className="text-sm font-semibold">Your answer</label>
        <span role="status" className="text-xs text-muted-foreground">
          {isSaving ? "Saving…" : latestSave?.status === "success" ? "Saved" : ""}
        </span>
      </div>
      <Textarea
        id={id}
        value={text}
        onChange={(event) => saveText(event.target.value)}
        placeholder="Explain it in your own words…"
        className="min-h-32 resize-y"
        aria-invalid={Boolean(saveError)}
        aria-describedby={saveError ? `${id}-error` : undefined}
      />
      {saveError && (
        <div className="space-y-2">
          <p id={`${id}-error`} role="alert" className="text-sm text-destructive">{saveError.message}</p>
          <Button variant="outline" onClick={() => save.mutate(text)}>Retry save</Button>
        </div>
      )}
      <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
        <p className="text-sm font-medium">Mastery {levelLabel(answer.masteryLevel)}</p>
        <span role="status" className="text-xs text-muted-foreground">{revisionStatus}</span>
      </div>
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            onClick={() => {
              cancel.reset();
              assess.mutate({ answerRevision: answer.revision, runId: crypto.randomUUID() });
            }}
            disabled={isAssessing || !canReview || !text.trim()}
          >
            {isAssessing ? "Assessing…" : "Assess answer"}
          </Button>
          {isAssessing && runId && (
            <Button variant="outline" disabled={cancel.isPending || cancel.isSuccess}
              onClick={() => cancel.mutate(runId)}>
              {cancel.isSuccess ? "Cancelling…" : "Cancel"}
            </Button>
          )}
        </div>
        <p className="text-xs text-muted-foreground">Assessment sends the saved answer and question to your configured provider.</p>
        {(cancel.error ?? latestAssessment?.error ?? review.error) && (
          <p role="alert" className="text-sm text-destructive">
            {(cancel.error ?? latestAssessment?.error ?? review.error)?.message}
          </p>
        )}
      </div>
      {assessments.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-sm font-semibold">Feedback history</h3>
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
  const [selectedLevel, setSelectedLevel] = useState(feedback.proposedLevel);
  const pending = acceptedLevel === null;
  const date = new Date(assessment.createdAt).toLocaleString();

  return (
    <details open={latest} className="rounded-md border border-border text-sm">
      <summary className="cursor-pointer px-3 py-2 font-medium">
        {pending ? "Proposed" : "Recorded"} {levelLabel(acceptedLevel ?? feedback.proposedLevel)}
        {!current && <span className="text-muted-foreground"> · Stale</span>}
      </summary>
      <div className="space-y-2 border-t border-border p-3">
        <p className="whitespace-pre-wrap wrap-anywhere">{feedback.feedback}</p>
        {feedback.evidence && (
          <blockquote className="border-l-2 border-border pl-2 whitespace-pre-wrap wrap-anywhere text-muted-foreground">
            {feedback.evidence}
          </blockquote>
        )}
        <dl className="grid grid-cols-[1fr_auto] gap-x-2 gap-y-1 text-xs">
          {Object.entries(rubricLabels).map(([key, label]) => (
            <div key={key} className="contents">
              <dt>{label}</dt>
              <dd>{feedback.rubric[key as keyof typeof rubricLabels]} / 3</dd>
            </div>
          ))}
        </dl>
        <p className="text-xs wrap-anywhere text-muted-foreground">
          {date} · Answer revision {assessment.answerRevision} · Rubric v{assessment.rubricVersion} · {assessment.model}
        </p>
        {!pending && acceptedLevel !== feedback.proposedLevel && (
          <p className="text-xs">Model proposed {levelLabel(feedback.proposedLevel)}.</p>
        )}
        {current && pending && (
          <div className="space-y-2 pt-1">
            <label className="block text-xs font-medium">
              Mastery level to record
              <select
                className="mt-1 w-full rounded-md border border-input bg-background px-2 py-1.5 text-sm"
                value={selectedLevel}
                onChange={(event) => setSelectedLevel(Number(event.target.value))}
                disabled={!canReview}
              >
                {levels.map((_, index) => <option key={index} value={index}>{levelLabel(index)}</option>)}
              </select>
            </label>
            <Button variant="outline" disabled={!canReview}
              onClick={() => onReview({ assessmentId: id, acceptedLevel: selectedLevel })}>
              Record mastery
            </Button>
          </div>
        )}
      </div>
    </details>
  );
}
