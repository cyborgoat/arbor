import { useIsMutating, useMutation, useMutationState, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, Check, CircleHelp, Sprout } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { ScrollPanel } from "@/components/ui/scroll-panel";
import { Textarea } from "@/components/ui/textarea";
import {
  UNKNOWN_ANSWER_TEXT,
  answerSaveKey,
  isUnknownAnswerText,
  nodeAnswerKey,
  nodeLearningQuery,
  nodeUnknownKey,
  useRecordUnknownAnswer,
  useSaveAnswer,
} from "@/features/learning/queries";
import { collectSetupAssessments, type PendingSetupAssessment } from "@/features/learning/setup-assessment-queue";
import { RequestConfirmation } from "@/features/settings/request-confirmation";
import { projectSetup } from "@/features/projects/queries";
import { cn } from "@/lib/utils";
import type { Project } from "@/lib/projects.gen";
import type { SetupQuestion } from "@/lib/setup.gen";
import { SetupFrame } from "./setup-frame";

export function AnswerQuestions({ project, questions, onInitialize }: {
  project: Project;
  questions: SetupQuestion[];
  onInitialize: (pending: PendingSetupAssessment[]) => void;
}) {
  const client = useQueryClient();
  const prepare = useMutation({
    mutationFn: () => collectSetupAssessments(client, questions),
    onSuccess: (pending) => {
      if (!pending.length) onInitialize(pending);
    },
  });
  const pending = prepare.data;
  const [index, select] = useState(() => Math.max(0, questions.findIndex((question) => !question.answered)));
  const question = questions[index] ?? questions[0];
  const count = questions.filter((item) => item.answered).length;
  const percent = questions.length > 0 ? Math.round((count / questions.length) * 100) : 0;
  const allAnswered = count === questions.length;
  const savingAnswers = useIsMutating({ mutationKey: answerSaveKey }) > 0;
  const markingUnknown = useIsMutating({ mutationKey: nodeUnknownKey(question.nodeId) }) > 0;
  const latest = useMutationState({
    filters: { mutationKey: nodeAnswerKey(question.nodeId), exact: true },
    select: (mutation) => mutation.state,
  }).at(-1);
  const unknownState = useMutationState({
    filters: { mutationKey: nodeUnknownKey(question.nodeId), exact: true },
    select: (mutation) => mutation.state,
  }).at(-1);
  const blocked =
    prepare.isPending
    || latest?.status === "pending"
    || latest?.status === "error"
    || unknownState?.status === "pending"
    || unknownState?.status === "error"
    || savingAnswers
    || markingUnknown;

  return (
    <SetupFrame
      projectId={project.id}
      project={project.title}
      step={2}
      title="Write your first answers"
      description="Explain each question in your own words. If you truly don’t know yet, skip it and keep going."
    >
      <div className="mb-3 flex shrink-0 items-center gap-3">
        <Progress value={percent} aria-label="Saved answers" className="h-1.5 max-w-48" />
        <p role="status" className="shrink-0 text-xs font-semibold text-muted-foreground tabular-nums">
          {count} of {questions.length} answered
        </p>
      </div>

      <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-border/85 bg-card shadow-xs">
        <div inert={prepare.isPending} className="flex min-h-0 flex-1 flex-col md:grid md:grid-cols-[13rem_minmax(0,1fr)]">
          <nav
            aria-label="Starter question checklist"
            className="shrink-0 border-b border-border/80 bg-muted/20 md:flex md:min-h-0 md:flex-col md:border-r md:border-b-0"
          >
            <ol className="flex gap-1.5 overflow-x-auto p-3 md:hidden">
              {questions.map((item, position) => (
                <QuestionNavItem
                  key={item.nodeId}
                  item={item}
                  position={position}
                  isCurrent={position === index}
                  blocked={blocked}
                  compact
                  onSelect={() => select(position)}
                />
              ))}
            </ol>
            <ScrollPanel fill label="Question checklist" className="hidden md:flex" contentClassName="p-2.5">
              <ol className="flex flex-col gap-0.5">
                {questions.map((item, position) => (
                  <QuestionNavItem
                    key={item.nodeId}
                    item={item}
                    position={position}
                    isCurrent={position === index}
                    blocked={blocked}
                    onSelect={() => select(position)}
                  />
                ))}
              </ol>
            </ScrollPanel>
          </nav>

          <ScrollPanel fill label="Current answer" className="min-w-0">
            <AnswerForm
              key={question.nodeId}
              projectId={project.id}
              question={question}
              index={index}
              total={questions.length}
              onUnknown={() => {
                const next = questions.findIndex((item, position) => position > index && !item.answered);
                if (next >= 0) select(next);
              }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Button
                  variant="outline"
                  className="h-10 min-w-28"
                  disabled={index === 0 || blocked}
                  onClick={() => select(index - 1)}
                >
                  <ArrowLeft className="size-4" aria-hidden="true" /> Back
                </Button>
                {index < questions.length - 1 && (
                  <Button
                    className="h-10 min-w-28"
                    disabled={blocked || !question.answered}
                    onClick={() => select(index + 1)}
                  >
                    Next <ArrowRight className="size-4" aria-hidden="true" />
                  </Button>
                )}
              </div>
            </AnswerForm>
          </ScrollPanel>
        </div>

        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2.5 border-t border-border/80 bg-muted/20 px-4 py-3 sm:px-5">
          {prepare.error && <p role="alert" className="text-xs text-destructive">{prepare.error.message}</p>}
          {!allAnswered && (
            <p className="text-xs text-muted-foreground">Answer or skip every question to continue.</p>
          )}
          {allAnswered && savingAnswers && (
            <p className="text-xs text-muted-foreground">Saving answers…</p>
          )}
          <Button
            size="compact"
            onClick={() => prepare.mutate()}
            disabled={blocked || !allAnswered}
          >
            <Sprout className="size-3.5" aria-hidden="true" />
            {prepare.isPending ? "Checking answers…" : "Initialize project"}
          </Button>
        </div>
      </div>
      {pending && pending.length > 0 && (
        <RequestConfirmation
          request="assessment"
          title={pending.length === 1 ? "Assess 1 starter answer?" : `Assess ${pending.length} starter answers?`}
          description="Arbor will finish setup and send each pending question and answer to your AI provider separately. Each assessment updates mastery."
          action="Initialize and assess"
          onCancel={prepare.reset}
          onConfirm={() => onInitialize(pending)}
        />
      )}
    </SetupFrame>
  );
}

function QuestionNavItem({
  item,
  position,
  isCurrent,
  blocked,
  compact = false,
  onSelect,
}: {
  item: SetupQuestion;
  position: number;
  isCurrent: boolean;
  blocked: boolean;
  compact?: boolean;
  onSelect: () => void;
}) {
  return (
    <li className={cn(compact ? "shrink-0" : "min-w-0")}>
      <button
        type="button"
        aria-current={isCurrent ? "step" : undefined}
        disabled={blocked}
        title={item.question}
        onClick={onSelect}
        className={cn(
          "flex items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm transition-colors hover:bg-muted/70 disabled:cursor-not-allowed",
          !compact && "w-full",
          isCurrent ? "bg-accent font-semibold text-primary" : "text-foreground/90",
        )}
      >
        <span
          className={cn(
            "grid size-5 shrink-0 place-items-center rounded-full text-[11px]",
            item.answered
              ? "bg-primary text-primary-foreground"
              : isCurrent
                ? "bg-card text-primary shadow-xs"
                : "bg-muted text-muted-foreground",
          )}
          aria-hidden="true"
        >
          {item.answered ? <Check className="size-3" /> : position + 1}
        </span>
        {compact ? (
          <span>
            Q{position + 1}
            <span className="sr-only">
              {item.answered ? " answered" : " unanswered"}
              {isCurrent ? ", current" : ""}
              : {item.question}
            </span>
          </span>
        ) : (
          <span className="min-w-0 truncate">{item.question}</span>
        )}
      </button>
    </li>
  );
}

function AnswerForm({ projectId, question, index, total, onUnknown, children }: {
  children: ReactNode;
  projectId: string;
  question: SetupQuestion;
  index: number;
  total: number;
  onUnknown: () => void;
}) {
  const client = useQueryClient();
  const refresh = () => client.invalidateQueries({ queryKey: projectSetup(projectId).queryKey });
  const { data, error, refetch } = useQuery(nodeLearningQuery(question.nodeId));
  const save = useSaveAnswer(question.nodeId, refresh);
  const unknown = useRecordUnknownAnswer(question.nodeId, refresh);
  const latest = useMutationState({
    filters: { mutationKey: nodeAnswerKey(question.nodeId), exact: true },
    select: (mutation) => mutation.state,
  }).at(-1);
  const [draft, setDraft] = useState<string | null>(null);
  const [writingAgain, setWritingAgain] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const unsaved = latest?.status === "pending" || latest?.status === "error";
  const text = draft ?? (unsaved && typeof latest.variables === "string" ? latest.variables : data?.answer.text) ?? "";
  const markedUnknown = !writingAgain && isUnknownAnswerText(text);
  const inputDisabled = !data || unknown.isPending;
  const busy = inputDisabled || latest?.status === "pending";

  useEffect(() => {
    heading.current?.focus();
  }, [index]);

  return (
    <div className="setup-enter space-y-3.5 px-4 py-4 sm:px-5 sm:py-5">
      <div>
        <p className="mb-1 text-[11px] font-semibold tracking-wide text-primary uppercase">
          Question {index + 1} of {total}
        </p>
        <h2
          ref={heading}
          tabIndex={-1}
          className="text-lg font-semibold leading-snug wrap-anywhere outline-none"
        >
          {question.question}
        </h2>
      </div>

      {markedUnknown ? (
        <div
          role="status"
          className="rounded-xl border border-border/80 bg-muted/35 px-4 py-4"
        >
          <div className="flex items-start gap-3">
            <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg bg-card text-muted-foreground shadow-xs">
              <CircleHelp className="size-4" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1 space-y-2">
              <div>
                <p className="text-sm font-semibold text-foreground">Skipped — I don’t know yet</p>
                <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                  Saved as Unexplored. You can come back and write your own answer anytime.
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="compact"
                disabled={busy}
                onClick={() => {
                  setWritingAgain(true);
                  setDraft("");
                }}
              >
                Write an answer instead
              </Button>
            </div>
          </div>
        </div>
      ) : (
        <div>
          <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1">
            <Label htmlFor="starter-answer">Your answer</Label>
            <span role="status" className="text-xs font-medium text-muted-foreground">
              {latest?.status === "pending" || unknown.isPending
                ? "Saving…"
                : question.answered
                  ? "Saved"
                  : ""}
            </span>
          </div>
          <Textarea
            id="starter-answer"
            placeholder="Explain it in your own words…"
            className="min-h-36 resize-y"
            disabled={inputDisabled}
            value={text}
            aria-invalid={latest?.status === "error" || unknown.isError}
            onChange={(event) => {
              setWritingAgain(true);
              setDraft(event.currentTarget.value);
              save.mutate(event.currentTarget.value);
            }}
          />
        </div>
      )}

      {children}

      {!markedUnknown && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-3">
          <p className="text-xs text-muted-foreground">Not ready to answer this one?</p>
          <Button
            type="button"
            variant="ghost"
            size="compact"
            className="text-muted-foreground hover:text-foreground"
            disabled={busy}
            onClick={() => {
              unknown.mutate(undefined, {
                onSuccess: () => {
                  setWritingAgain(false);
                  setDraft(UNKNOWN_ANSWER_TEXT);
                  onUnknown();
                },
              });
            }}
          >
            <CircleHelp className="size-3.5" aria-hidden="true" />
            {unknown.isPending ? "Skipping…" : "Skip — I don’t know"}
          </Button>
        </div>
      )}

      {error && (
        <div className="space-y-2">
          <p role="alert" className="text-xs font-medium text-destructive">{error.message}</p>
          <Button variant="outline" size="compact" onClick={() => void refetch()}>Retry loading answer</Button>
        </div>
      )}
      {(latest?.status === "error" || unknown.isError) && (
        <div className="space-y-2">
          <p role="alert" className="text-xs font-medium text-destructive">
            {unknown.error?.message ?? latest?.error?.message}
          </p>
          <Button
            variant="outline"
            size="compact"
            onClick={() => {
              if (unknown.isError) unknown.mutate();
              else save.mutate(text);
            }}
          >
            Retry save
          </Button>
        </div>
      )}
    </div>
  );
}
