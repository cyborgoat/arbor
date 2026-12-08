import { useState } from "react";
import { ArrowLeft, ArrowRight, Check, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollPanel, StickyActionBar } from "@/components/ui/scroll-panel";
import { normalizeQuestion } from "@/features/graph/normalize-question";
import type { Project } from "@/lib/projects.gen";
import type { AcceptProposalInput, GraphProposal } from "@/lib/proposals.gen";
import { SetupFrame } from "./setup-frame";

export function ReviewQuestions({
  project, proposal, busy, error, approve, finishManual, onBack, backing,
}: {
  project: Project;
  proposal: GraphProposal;
  busy: boolean;
  error: Error | null;
  approve: (input: AcceptProposalInput) => void;
  finishManual: () => void;
  onBack: () => void;
  backing: boolean;
}) {
  const [drafts, setDrafts] = useState(() => proposal.suggestions.map((suggestion) => ({ ...suggestion })));
  const normalizedRoot = normalizeQuestion(project.root.question);
  const normalizedDrafts = drafts.map((draft) => normalizeQuestion(draft.question));
  const invalid = drafts.length === 0
    || normalizedDrafts.some((question) => !question || question === normalizedRoot)
    || new Set(normalizedDrafts).size !== drafts.length;
  const blocked = busy || backing;

  function update(id: string, question: string) {
    setDrafts((previous) => previous.map((draft) => draft.id === id ? { ...draft, question } : draft));
  }

  function remove(id: string) {
    setDrafts((previous) => previous.filter((draft) => draft.id !== id));
  }

  return (
    <SetupFrame
      projectId={project.id}
      project={project.title}
      step={1}
      title="Review your starter questions"
      description="Edit the questions to fit your goal. Remove any you don’t want with the trash control. You’ll write an answer for each remaining question."
      onBackToGenerate={onBack}
      backDisabled={blocked}
    >
      <form
        className="flex min-h-0 flex-1 flex-col"
        onSubmit={(event) => {
          event.preventDefault();
          if (!blocked && !invalid) {
            approve({
              proposalId: proposal.id,
              decisions: drafts.map(({ id, question }) => ({ type: "create", suggestionId: id, question })),
            });
          }
        }}
      >
        <ScrollPanel fill label="Starter questions" className="pr-0.5">
          <fieldset disabled={blocked} className="min-w-0">
            <legend className="sr-only">Starter questions</legend>
            <ol className="grid gap-3 pb-1">
              {drafts.map(({ id, question, rationale }, index) => {
                const normalized = normalizeQuestion(question);
                const duplicate = normalized === normalizedRoot || normalizedDrafts.filter((item) => item === normalized).length > 1;
                return (
                  <li
                    key={id}
                    className="setup-question grid gap-2.5 rounded-2xl border border-border/85 bg-card px-4 py-4 shadow-xs transition-colors sm:px-5"
                    style={{ animationDelay: `${index * 45}ms` }}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-accent text-sm font-semibold text-primary" aria-hidden="true">
                        {index + 1}
                      </span>
                      <Input
                        value={question}
                        aria-label={`Question ${index + 1}`}
                        aria-invalid={!normalized || duplicate}
                        maxLength={500}
                        onChange={(event) => update(id, event.currentTarget.value)}
                        className="min-w-0 flex-1"
                      />
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        aria-label={`Remove question ${index + 1}`}
                        title="Remove question"
                        className="shrink-0 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                        onClick={() => remove(id)}
                      >
                        <Trash2 className="size-4" aria-hidden="true" />
                      </Button>
                    </div>
                    <p className="text-sm leading-relaxed wrap-anywhere text-muted-foreground sm:pl-11">{rationale}</p>
                    {duplicate && <p className="text-xs font-medium text-destructive sm:pl-11">Choose a distinct question.</p>}
                    {!normalized && <p className="text-xs font-medium text-destructive sm:pl-11">Enter a question or remove it.</p>}
                  </li>
                );
              })}
            </ol>
          </fieldset>
          {drafts.length === 0 && (
            <p role="status" className="mt-3 text-sm font-medium text-destructive">
              Keep at least one question, or go back to generate a new set.
            </p>
          )}
          {error && <p role="alert" className="mt-3 text-sm font-medium text-destructive">{error.message}</p>}
        </ScrollPanel>

        <StickyActionBar className="flex flex-wrap items-center gap-2.5">
          <Button type="button" variant="outline" disabled={blocked} onClick={onBack}>
            <ArrowLeft className="size-4" aria-hidden="true" /> {backing ? "Going back…" : "Back"}
          </Button>
          <Button type="submit" disabled={blocked || invalid}>
            Continue <ArrowRight className="size-4" aria-hidden="true" />
          </Button>
          <Button type="button" variant="outline" disabled={blocked} onClick={finishManual}>Continue manually</Button>
          <Badge variant={drafts.length > 0 ? "secondary" : "destructive"} role="status" className="ml-auto">
            {drafts.length > 0 && <Check className="size-3" aria-hidden="true" />}
            {drafts.length > 0 ? `${drafts.length} question${drafts.length === 1 ? "" : "s"}` : "Need at least one question."}
          </Badge>
        </StickyActionBar>
      </form>
    </SetupFrame>
  );
}
