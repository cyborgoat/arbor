import { useMutationState, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, Check, Map } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Textarea } from "@/components/ui/textarea";
import { nodeAnswerKey, nodeLearningQuery, useSaveAnswer } from "@/features/learning/queries";
import { projectSetup } from "@/features/projects/queries";
import type { Project } from "@/lib/projects.gen";
import type { SetupQuestion } from "@/lib/setup.gen";
import { SetupFrame } from "./setup-frame";

export function AnswerQuestions({ project, questions, finish, finishError, finishing }: {
  project: Project;
  questions: SetupQuestion[];
  finish: () => void;
  finishError: Error | null;
  finishing: boolean;
}) {
  const [index, select] = useState(() => Math.max(0, questions.findIndex((question) => !question.answered)));
  const question = questions[index] ?? questions[0];
  const count = questions.filter((item) => item.answered).length;
  const percent = questions.length > 0 ? Math.round((count / questions.length) * 100) : 0;
  const latest = useMutationState({
    filters: { mutationKey: nodeAnswerKey(question.nodeId), exact: true },
    select: (mutation) => mutation.state,
  }).at(-1);
  const blocked = finishing || latest?.status === "pending" || latest?.status === "error";

  return (
    <SetupFrame
      project={project.title}
      step={2}
      title="Write your first answers"
      description="Take the questions one at a time and explain each in your own words. Your answers save on this device as you go."
    >
      <div className="mb-5 flex items-center gap-3">
        <Progress value={percent} aria-label="Saved answers" className="max-w-56" />
        <p role="status" className="shrink-0 text-xs font-semibold text-muted-foreground tabular-nums">
          {count} of {questions.length} answered
        </p>
      </div>

      <div className="grid items-start gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,17rem)]">
        <Card className="min-w-0 overflow-hidden">
          <AnswerForm
            key={question.nodeId}
            projectId={project.id}
            question={question}
            index={index}
            total={questions.length}
            disabled={finishing}
          />
          <div className="flex flex-wrap justify-between gap-2 border-t border-border/80 bg-muted/25 px-5 py-3.5 sm:px-6">
            <Button variant="outline" size="compact" disabled={index === 0 || blocked} onClick={() => select(index - 1)}>
              <ArrowLeft className="size-3.5" aria-hidden="true" /> Back
            </Button>
            {index < questions.length - 1 && (
              <Button size="compact" disabled={blocked || !question.answered} onClick={() => select(index + 1)}>
                Next question <ArrowRight className="size-3.5" aria-hidden="true" />
              </Button>
            )}
          </div>
        </Card>

        <nav aria-label="Starter question checklist" className="rounded-2xl border border-border/85 bg-card p-2.5 shadow-xs">
          <ol className="space-y-1">
            {questions.map((item, position) => {
              const isCurrent = position === index;
              return (
                <li key={item.nodeId}>
                  <button
                    type="button"
                    aria-current={isCurrent ? "step" : undefined}
                    disabled={blocked}
                    onClick={() => select(position)}
                    className={`flex w-full items-start gap-2.5 rounded-xl px-2.5 py-2 text-left text-sm wrap-anywhere transition-colors hover:bg-muted/70 disabled:cursor-not-allowed ${
                      isCurrent ? "bg-accent font-semibold text-primary" : "text-foreground/90"
                    }`}
                  >
                    <span
                      className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-full text-xs ${
                        item.answered
                          ? "bg-primary text-primary-foreground"
                          : isCurrent
                            ? "bg-card text-primary shadow-xs"
                            : "bg-muted text-muted-foreground"
                      }`}
                      aria-hidden="true"
                    >
                      {item.answered ? <Check className="size-3" /> : position + 1}
                    </span>
                    <span className="min-w-0 leading-snug">
                      {item.question}
                      <span className="sr-only">{item.answered ? " answered" : " unanswered"}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>
      </div>

      {finishError && <p role="alert" className="mt-3 text-sm font-medium text-destructive">{finishError.message}</p>}
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <Button onClick={finish} disabled={blocked || count !== questions.length}>
          <Map className="size-4" aria-hidden="true" /> {finishing ? "Opening learning map…" : "Open learning map"}
        </Button>
        {count !== questions.length && (
          <p className="text-xs text-muted-foreground">Save an answer to every question to open the map.</p>
        )}
      </div>
    </SetupFrame>
  );
}

function AnswerForm({ projectId, question, index, total, disabled }: {
  projectId: string;
  question: SetupQuestion;
  index: number;
  total: number;
  disabled: boolean;
}) {
  const client = useQueryClient();
  const { data, error, refetch } = useQuery(nodeLearningQuery(question.nodeId));
  const save = useSaveAnswer(question.nodeId, () => client.invalidateQueries({ queryKey: projectSetup(projectId).queryKey }));
  const latest = useMutationState({
    filters: { mutationKey: nodeAnswerKey(question.nodeId), exact: true },
    select: (mutation) => mutation.state,
  }).at(-1);
  const [draft, setDraft] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const unsaved = latest?.status === "pending" || latest?.status === "error";
  const text = draft ?? (unsaved && typeof latest.variables === "string" ? latest.variables : data?.answer.text) ?? "";

  useEffect(() => {
    heading.current?.focus();
  }, [index]);

  return (
    <div className="setup-enter px-5 py-5 sm:px-6 sm:py-6">
      <p className="mb-1.5 text-xs font-semibold tracking-wide text-primary uppercase">
        Question {index + 1} of {total}
      </p>
      <h2 ref={heading} tabIndex={-1} className="text-xl font-semibold leading-snug wrap-anywhere outline-none">
        {question.question}
      </h2>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-1">
        <Label htmlFor="starter-answer">Your answer</Label>
        <span role="status" className="text-xs font-medium text-muted-foreground">
          {latest?.status === "pending" ? "Saving…" : question.answered ? "Saved on this device" : ""}
        </span>
      </div>
      <Textarea
        id="starter-answer"
        placeholder="Explain it in your own words…"
        className="mt-2 min-h-40 resize-y"
        disabled={!data || disabled}
        value={text}
        aria-invalid={latest?.status === "error"}
        onChange={(event) => {
          setDraft(event.currentTarget.value);
          save.mutate(event.currentTarget.value);
        }}
      />
      {error && (
        <div className="mt-3 space-y-2">
          <p role="alert" className="text-xs font-medium text-destructive">{error.message}</p>
          <Button variant="outline" size="compact" onClick={() => void refetch()}>Retry loading answer</Button>
        </div>
      )}
      {latest?.status === "error" && (
        <div className="mt-3 space-y-2">
          <p role="alert" className="text-xs font-medium text-destructive">{latest.error?.message}</p>
          <Button variant="outline" size="compact" onClick={() => save.mutate(text)}>Retry save</Button>
        </div>
      )}
    </div>
  );
}
