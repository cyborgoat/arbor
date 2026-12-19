import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Check, ChevronDown, Plus, RotateCw, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { RequestConfirmation } from "@/features/settings/request-confirmation";
import type { Node } from "@/lib/graph.gen";
import { ProposalRequestError, proposals } from "@/lib/proposals-ipc";
import { finishReview, generateQuestions, resolveSuggestion, saveQuestionDrafts, type QuestionReview } from "./question-generation";
import { graphQuery } from "./queries";
import { reviewQuestions, type QuestionDraft } from "./question-review";

interface Props {
  projectId: string;
  target: Node;
  review?: QuestionReview;
  suggestionId?: string;
  hasGoal: boolean;
  isRoot: boolean;
  nodes: Node[];
  onClose: () => void;
  onAccepted: (count: number) => void;
}

export function ProposalDialog(props: Props) {
  const { projectId, target, review, hasGoal, isRoot, onClose } = props;
  const disclosure = `Arbor will send this question${hasGoal ? " and the project’s learning goal" : ""} to your AI provider. Review the suggestions on the graph or in Activity before adding them.`;
  function generate() {
    void generateQuestions({ projectId, nodeId: target.id, question: target.question });
  }

  if (review) {
    return <ReviewDialog {...props} review={review} disclosure={disclosure} onRegenerate={generate} />;
  }
  return (
    <RequestConfirmation
      request="generation"
      title={isRoot ? "Generate questions?" : "Expand question?"}
      subject={target.question}
      description={disclosure}
      action="Generate questions"
      onCancel={onClose}
      onConfirm={() => { onClose(); generate(); }}
    />
  );
}

function ReviewDialog({ review, suggestionId, nodes, onClose, onAccepted, disclosure, target, onRegenerate }: Props & {
  review: QuestionReview;
  disclosure: string;
  onRegenerate: () => void;
}) {
  const client = useQueryClient();
  const { proposalId, projectId, runId } = review;
  const [drafts, setDrafts] = useState(review.drafts);
  const [expanded, setExpanded] = useState<string>();
  const [confirmAgain, setConfirmAgain] = useState(false);
  const single = drafts.find((draft) => draft.id === suggestionId);
  const partial = Boolean(single && drafts.length > 1);
  const accept = useMutation({
    mutationFn: partial ? proposals.acceptOne : proposals.accept,
    onSuccess: async (result) => {
      onAccepted(result.acceptedCount);
      if (single && result.remainingProposalId) {
        resolveSuggestion(runId, single.id, result.remainingProposalId);
      } else {
        finishReview(runId, { outcome: "added", count: result.acceptedCount });
      }
      await client.invalidateQueries({ queryKey: graphQuery(projectId).queryKey });
    },
  });
  const discard = useMutation<void, Error, boolean>({
    mutationFn: () => proposals.discard(proposalId),
    onSuccess: (_, regenerate) => {
      onClose();
      finishReview(runId, { outcome: "discarded" });
      if (regenerate) onRegenerate();
    },
  });
  const saving = accept.isPending || discard.isPending;

  function close() {
    if (saving) return;
    saveQuestionDrafts(runId, drafts);
    onClose();
  }

  function skip() {
    if (!single || saving) return;
    if (!partial) return discard.mutate(false);
    onClose();
    resolveSuggestion(runId, single.id);
  }

  function changeDraft(id: string, values: Partial<Pick<QuestionDraft, "question" | "accepted">>) {
    if (!needsPreview) accept.reset();
    discard.reset();
    setDrafts((items) => items.map((item) => item.id === id ? { ...item, ...values } : item));
  }

  const { rows, decisions, invalid } = reviewQuestions(single ? [{ ...single, accepted: true }] : drafts, nodes);
  const count = drafts.filter((draft) => draft.accepted).length;
  const shownError = discard.error ?? accept.error;
  const reason = accept.error instanceof ProposalRequestError ? accept.error.reason : null;
  const needsPreview = reason?.code === "stale" || reason?.code === "proposalNotFound";

  function approve() {
    if (!decisions.length || invalid || saving) return;
    discard.reset();
    accept.mutate({ proposalId, decisions });
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open) close(); }}>
      <DialogContent className={single ? "max-w-md" : "max-w-2xl"} onInteractOutside={(event) => event.preventDefault()}>
        <DialogHeader className="flex-row items-center justify-between gap-3 space-y-0 pt-4">
          <DialogTitle>{single ? "Pending question" : "Review questions"}</DialogTitle>
          <Button variant="ghost" size="icon-sm" onClick={close} disabled={saving} aria-label="Close proposal">
            <X className="size-4" aria-hidden="true" />
          </Button>
        </DialogHeader>

        <div className="min-h-0 overflow-y-auto overscroll-contain px-5 pb-2">
          <p className="line-clamp-2 text-[13px] leading-5 wrap-anywhere text-muted-foreground" title={review.question}>
            {review.question}
          </p>
          <ul className="mt-3 divide-y divide-divider border-t border-divider">
            {rows.map(({ draft, issue, hint }, index) => {
              const open = single || expanded === draft.id;
              const link = decisions.some((item) => item.suggestionId === draft.id && item.type === "reuse");
              return (
                <li key={draft.id} className="py-3 last:pb-1">
                  <div className="flex items-start gap-3">
                    <button
                      type="button"
                      className="group flex min-h-8 min-w-0 flex-1 items-start gap-2 rounded-md py-1.5 text-left text-sm leading-5 font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      aria-expanded={expanded === draft.id}
                      aria-label={`Edit or view details for ${draft.question || "question " + (index + 1)}`}
                      onClick={() => setExpanded(expanded === draft.id ? undefined : draft.id)}
                    >
                      <ChevronDown aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform group-aria-expanded:rotate-180" />
                      <span className={draft.accepted ? "wrap-anywhere" : "wrap-anywhere text-muted-foreground"}>
                        {expanded === draft.id ? "Edit question" : draft.question || "Untitled question"}
                      </span>
                    </button>
                    {!single && (
                      <QuestionChoice draft={draft} disabled={saving} onChange={(accepted) => changeDraft(draft.id, { accepted })} />
                    )}
                  </div>
                  <div className="space-y-2 pl-6 text-xs leading-5 wrap-anywhere text-muted-foreground">
                    {expanded === draft.id && (
                      <Textarea
                        className="mt-2 min-h-16"
                        rows={2}
                        aria-label={`Suggested question ${index + 1}`}
                        aria-invalid={Boolean(issue)}
                        maxLength={500}
                        value={draft.question}
                        disabled={saving}
                        onChange={(event) => changeDraft(draft.id, { question: event.currentTarget.value })}
                      />
                    )}
                    {open && <p>{draft.rationale}</p>}
                    {issue ? (
                      <p role="alert" className="font-medium text-destructive">{issue}</p>
                    ) : hint && (open || link || draft.candidates.some((candidate) => candidate.exact)) && (
                      <p>{hint}</p>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          {shownError && <p role="alert" className="mt-3 text-sm text-destructive">{shownError.message}</p>}
        </div>

        <DialogFooter className="items-center">
          {!single && <span role="status" className="mr-auto text-xs text-muted-foreground">{count} of {drafts.length} accepted</span>}
          {needsPreview ? (
            <>
              <Button variant="outline" onClick={() => discard.mutate(false)} disabled={saving}>Discard all</Button>
              <Button disabled={saving} onClick={() => setConfirmAgain(true)}>
                <RotateCw aria-hidden="true" /> Generate again
              </Button>
            </>
          ) : single ? (
            <>
              <Button variant="outline" onClick={skip} disabled={saving}>Skip</Button>
              <Button onClick={approve} disabled={saving || invalid}>
                <Check aria-hidden="true" /> {accept.isPending ? "Adding…" : "Accept"}
              </Button>
            </>
          ) : count ? (
            <Button onClick={approve} disabled={saving || invalid}>
              <Plus aria-hidden="true" />
              {accept.isPending ? "Adding…" : `Add ${count} ${count === 1 ? "question" : "questions"}`}
            </Button>
          ) : (
            <Button variant="outline" onClick={() => discard.mutate(false)} disabled={saving}>
              {discard.isPending ? "Discarding…" : "Discard all"}
            </Button>
          )}
        </DialogFooter>
        {confirmAgain && (
          <RequestConfirmation
            request="generation"
            title="Generate questions again?"
            subject={target.question}
            description={disclosure}
            action="Generate again"
            onCancel={() => setConfirmAgain(false)}
            onConfirm={() => { setConfirmAgain(false); discard.mutate(true); }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function QuestionChoice({ draft, disabled, onChange }: {
  draft: QuestionDraft;
  disabled: boolean;
  onChange: (accepted: boolean) => void;
}) {
  return (
    <fieldset className="flex shrink-0 gap-0.5 rounded-lg bg-muted p-0.5 disabled:opacity-50" disabled={disabled}>
      <legend className="sr-only">{draft.question}</legend>
      {[true, false].map((accepted) => {
        const label = accepted ? "Accept" : "Skip";
        return (
          <label key={label} className="cursor-pointer">
            <input type="radio" className="peer sr-only" name={draft.id} value={label}
              checked={draft.accepted === accepted} onChange={() => onChange(accepted)} />
            <span className="block rounded-md px-2.5 py-1 text-xs leading-5 font-medium text-muted-foreground transition-colors hover:text-foreground peer-checked:bg-card peer-checked:text-foreground peer-checked:shadow-xs peer-focus-visible:ring-2 peer-focus-visible:ring-ring">
              {label}
            </span>
          </label>
        );
      })}
    </fieldset>
  );
}
