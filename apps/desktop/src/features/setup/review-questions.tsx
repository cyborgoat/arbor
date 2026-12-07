import { useState } from "react";
import { ArrowRight, Check } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { normalizeQuestion } from "@/features/graph/normalize-question";
import type { Project } from "@/lib/projects.gen";
import type { AcceptProposalInput, GraphProposal } from "@/lib/proposals.gen";
import { SetupFrame } from "./setup-frame";

export function ReviewQuestions({ project, proposal, busy, error, approve, finishManual }: {
  project: Project;
  proposal: GraphProposal;
  busy: boolean;
  error: Error | null;
  approve: (input: AcceptProposalInput) => void;
  finishManual: () => void;
}) {
  const [drafts, setDrafts] = useState(() => proposal.suggestions.map((suggestion) => ({
    ...suggestion,
    kept: true,
  })));
  const kept = drafts.filter((draft) => draft.kept);
  const normalizedRoot = normalizeQuestion(project.root.question);
  const normalizedKept = kept.map((draft) => normalizeQuestion(draft.question));
  const invalid = kept.length === 0 || normalizedKept.some((question) => !question || question === normalizedRoot)
    || new Set(normalizedKept).size !== kept.length;

  function update(id: string, change: Partial<Pick<(typeof drafts)[number], "kept" | "question">>) {
    setDrafts((previous) => previous.map((draft) => draft.id === id ? { ...draft, ...change } : draft));
  }

  return (
    <SetupFrame
      project={project.title}
      step={1}
      title="Review your starter questions"
      description="Edit the questions to fit your goal and uncheck any you want to leave out. You’ll write an answer for each question you keep."
    >
      <form onSubmit={(event) => {
        event.preventDefault();
        if (!busy && !invalid) {
          approve({
            proposalId: proposal.id,
            decisions: kept.map(({ id, question }) => ({ type: "create", suggestionId: id, question })),
          });
        }
      }}>
        <fieldset disabled={busy}>
          <legend className="sr-only">Starter questions to keep</legend>
          <ol className="grid gap-3">
            {drafts.map(({ id, kept, question, rationale }, index) => {
              const normalized = normalizeQuestion(question);
              const duplicate = normalized === normalizedRoot || normalizedKept.filter((item) => item === normalized).length > 1;
              const checkId = `keep-question-${id}`;
              return (
                <li
                  key={id}
                  className={`setup-question grid gap-2.5 rounded-2xl border border-border/85 px-4 py-4 shadow-xs transition-colors sm:px-5 ${kept ? "bg-card" : "bg-muted/55 opacity-75"}`}
                  style={{ animationDelay: `${index * 45}ms` }}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-accent text-sm font-semibold text-primary" aria-hidden="true">
                      {index + 1}
                    </span>
                    <Input
                      value={question}
                      aria-label={`Question ${index + 1}`}
                      aria-invalid={kept && (!normalized || duplicate)}
                      maxLength={500}
                      onChange={(event) => update(id, { question: event.currentTarget.value })}
                    />
                  </div>
                  <p className="text-sm leading-relaxed wrap-anywhere text-muted-foreground sm:pl-11">{rationale}</p>
                  <div className="flex items-center gap-2 sm:pl-11">
                    <Checkbox
                      id={checkId}
                      checked={kept}
                      aria-label={`Keep question ${index + 1}`}
                      onCheckedChange={(checked) => update(id, { kept: checked === true })}
                    />
                    <Label htmlFor={checkId} className="cursor-pointer text-sm font-medium">
                      Keep question
                    </Label>
                  </div>
                  {kept && duplicate && <p className="text-xs font-medium text-destructive sm:pl-11">Choose a distinct question.</p>}
                  {kept && !normalized && <p className="text-xs font-medium text-destructive sm:pl-11">Enter a question or uncheck it.</p>}
                </li>
              );
            })}
          </ol>
        </fieldset>
        {error && <p role="alert" className="mt-3 text-sm font-medium text-destructive">{error.message}</p>}
        <div className="mt-6 flex flex-wrap items-center gap-2.5">
          <Button type="submit" disabled={busy || invalid}>
            Keep questions and continue <ArrowRight className="size-4" aria-hidden="true" />
          </Button>
          <Button variant="outline" disabled={busy} onClick={finishManual}>Continue manually</Button>
          <Badge variant={kept.length > 0 ? "secondary" : "destructive"} role="status" className="ml-auto">
            {kept.length > 0 && <Check className="size-3" aria-hidden="true" />}
            {kept.length > 0 ? `${kept.length} of ${drafts.length} kept` : "Keep at least one question."}
          </Badge>
        </div>
      </form>
    </SetupFrame>
  );
}
