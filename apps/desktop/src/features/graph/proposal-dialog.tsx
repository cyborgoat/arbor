import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Node } from "@/lib/graph.gen";
import type { GraphProposal, ProposalDecision } from "@/lib/proposals.gen";
import { ProposalRequestError, proposals } from "@/lib/proposals-ipc";
import { graphQuery } from "./queries";

interface Props {
  projectId: string;
  target: Node;
  hasGoal: boolean;
  isRoot: boolean;
  nodes: Node[];
  onClose: () => void;
  onAccepted: (count: number) => void;
}

type ActiveRun = { id?: string; cancelRequested?: boolean };
type Draft = { question: string; choice: string };

function normalizeQuestion(text: string) {
  return text.trim().replace(/[?!.？！。]+$/u, "").trim().replace(/\s+/gu, " ").toLowerCase();
}

export function ProposalDialog({ projectId, target, hasGoal, isRoot, nodes, onClose, onAccepted }: Props) {
  const client = useQueryClient();
  const dialog = useRef<HTMLDialogElement>(null);
  const stagedId = useRef<string | null>(null);
  const active = useRef<ActiveRun | null>(null);
  const [proposal, setProposal] = useState<GraphProposal | null>(null);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [running, setRunning] = useState(false);
  const [canCancel, setCanCancel] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [cancelled, setCancelled] = useState(false);

  const accept = useMutation({
    mutationFn: proposals.accept,
    onSuccess: async () => client.invalidateQueries({ queryKey: graphQuery(projectId).queryKey }),
  });

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => {
      element?.close();
      const run = active.current;
      active.current = null;
      if (run?.id) void proposals.cancel(run.id).catch(() => {});
      if (stagedId.current) void proposals.discard(stagedId.current).catch(() => {});
    };
  }, []);

  function clearPreview() {
    const id = stagedId.current;
    stagedId.current = null;
    if (id) void proposals.discard(id).catch(() => {});
    setProposal(null);
    accept.reset();
  }

  async function generate() {
    if (active.current) return;
    clearPreview();
    const run: ActiveRun = {};
    active.current = run;
    setRunning(true);
    setCancelled(false);
    setError(null);

    function finish() {
      active.current = null;
      setRunning(false);
      setCanCancel(false);
      setCancelling(false);
    }

    try {
      run.id = await proposals.start({ projectId, targetNodeId: target.id }, (event) => {
        if (active.current !== run) {
          if (event.type === "ready") void proposals.discard(event.proposal.id).catch(() => {});
          return;
        }
        finish();
        if (event.type === "ready") {
          if (run.cancelRequested) {
            void proposals.discard(event.proposal.id).catch(() => {});
            setCancelled(true);
            return;
          }
          stagedId.current = event.proposal.id;
          setProposal(event.proposal);
          setDrafts(event.proposal.suggestions.map((suggestion) => ({
            question: suggestion.question,
            choice: suggestion.candidates.some((candidate) => candidate.exact) ? "skip" : "create",
          })));
        } else if (event.error.code === "provider" && event.error.detail === "cancelled") {
          setCancelled(true);
        } else {
          setError(new ProposalRequestError(event.error));
        }
      });
      if (active.current === run) {
        setCanCancel(true);
      } else {
        void proposals.cancel(run.id).catch(() => {});
      }
    } catch (error) {
      if (active.current !== run) return;
      finish();
      setError(error as Error);
    }
  }

  async function cancel() {
    const run = active.current;
    if (!run?.id) return;
    run.cancelRequested = true;
    setCancelling(true);
    setError(null);
    try {
      await proposals.cancel(run.id);
    } catch (error) {
      if (active.current === run) {
        run.cancelRequested = false;
        setCancelling(false);
        setError(error as Error);
      }
    }
  }

  function close() {
    if (!accept.isPending) onClose();
  }

  function changeDraft(index: number, values: Partial<Draft>) {
    accept.reset();
    setDrafts((items) => items.map((item, i) => i === index ? { ...item, ...values } : item));
  }

  const existing = new Set(nodes.map((node) => normalizeQuestion(node.question)));
  const chosen = new Set<string>();
  const decisions: ProposalDecision[] = [];
  let invalid = false;
  for (const [index, draft] of drafts.entries()) {
    const suggestion = proposal?.suggestions[index];
    if (!suggestion || draft.choice === "skip") continue;
    if (draft.choice === "create") {
      const normalized = normalizeQuestion(draft.question);
      if (!normalized || existing.has(normalized)) invalid = true;
      existing.add(normalized);
      decisions.push({ type: "create", suggestionId: suggestion.id, question: draft.question });
    } else {
      if (chosen.has(draft.choice)) invalid = true;
      chosen.add(draft.choice);
      decisions.push({ type: "reuse", suggestionId: suggestion.id, nodeId: draft.choice });
    }
  }

  const shownError = accept.error ?? error;
  const reason = shownError instanceof ProposalRequestError ? shownError.reason : null;
  const needsSettings = reason?.code === "provider" && reason.detail === "notConfigured";
  const needsPreview = reason?.code === "stale" || reason?.code === "proposalNotFound";

  function approve() {
    if (!proposal || !decisions.length || invalid || accept.isPending) return;
    accept.mutate({ proposalId: proposal.id, decisions }, {
      onSuccess: (count) => {
        stagedId.current = null;
        onAccepted(count);
      },
    });
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby="proposal-title"
      onCancel={(event) => { event.preventDefault(); close(); }}
      className="m-auto max-h-[85dvh] w-[calc(100%-2rem)] max-w-2xl overflow-hidden rounded-xl border border-border bg-card p-0 text-foreground shadow-lg backdrop:bg-black/40"
    >
      <div className="flex max-h-[85dvh] flex-col">
        <header className="flex items-center justify-between gap-3 border-b border-border px-5 py-4">
          <h2 id="proposal-title" className="font-display text-3xl text-primary">
            {isRoot ? "Generate questions" : "Expand question"}
          </h2>
          <Button variant="outline" onClick={close} disabled={accept.isPending} aria-label="Close proposal" className="size-8 px-0">
            <X size={16} aria-hidden="true" />
          </Button>
        </header>

        <div className="min-h-0 overflow-y-auto px-5 py-4">
          <p className="font-medium wrap-anywhere">{target.question}</p>
          {!proposal && !running && (
            <p className="mt-2 text-sm text-muted-foreground">
              Arbor sends this question{hasGoal ? " and the project’s learning goal" : ""} to your configured AI provider.
              You can review the suggested prerequisites before adding them.
            </p>
          )}
          {running && (
            <p role="status" className="mt-3 text-sm text-muted-foreground">
              {cancelling ? "Cancelling generation…" : "Generating prerequisites…"}
            </p>
          )}
          {cancelled && <p role="status" className="mt-3 text-sm text-muted-foreground">Generation cancelled.</p>}
          {proposal && (
            <>
              <p className="mt-2 text-sm text-muted-foreground">Review the suggested prerequisites and choose which to add.</p>
              <ul className="mt-4 space-y-3">
                {proposal.suggestions.map((suggestion, index) => {
                  const draft = drafts[index];
                  if (!draft) return null;
                  const sameQuestion = nodes.some((node) =>
                    normalizeQuestion(node.question) === normalizeQuestion(draft.question));
                  const hasCandidates = suggestion.candidates.length > 0;
                  return (
                    <li key={suggestion.id} className="grid gap-2 rounded-lg border border-border p-3">
                      <Input
                        aria-label={`Suggested question ${index + 1}`}
                        aria-invalid={draft.choice === "create" && (sameQuestion || !normalizeQuestion(draft.question))}
                        maxLength={500}
                        value={draft.question}
                        disabled={accept.isPending || (draft.choice !== "create" && draft.choice !== "skip")}
                        onChange={(event) => changeDraft(index, { question: event.currentTarget.value })}
                      />
                      <p className="text-sm text-muted-foreground wrap-anywhere">{suggestion.rationale}</p>
                      {draft.choice === "create" && sameQuestion && (
                        <p className="text-sm text-destructive">This question already exists in the project.</p>
                      )}
                      {hasCandidates && (
                        <ul className="grid gap-1 text-sm text-muted-foreground">
                          {suggestion.candidates.map((candidate) => (
                            <li key={candidate.nodeId} className="wrap-anywhere">
                              <span className="font-medium">{candidate.exact ? "Existing match" : "Similar question"}</span>
                              {" · "}{candidate.question}
                              {!candidate.canReuse && " · Reuse unavailable"}
                            </li>
                          ))}
                        </ul>
                      )}
                      <label className="flex items-center gap-2 text-sm font-medium">
                        Action
                        <select
                          aria-label={`Action for suggested question ${index + 1}`}
                          className="min-w-0 flex-1 rounded-md border border-input bg-background px-2 py-1.5"
                          value={draft.choice}
                          disabled={accept.isPending}
                          onChange={(event) => changeDraft(index, { choice: event.currentTarget.value })}
                        >
                          <option value="create">Add new question</option>
                          {suggestion.candidates.filter((candidate) => candidate.canReuse).map((candidate) => (
                            <option key={candidate.nodeId} value={candidate.nodeId}>Reuse {candidate.question}</option>
                          ))}
                          <option value="skip">Skip</option>
                        </select>
                      </label>
                    </li>
                  );
                })}
              </ul>
              {invalid && <p role="status" className="mt-2 text-sm text-destructive">Review empty questions, duplicates, or nodes chosen more than once.</p>}
            </>
          )}
          {shownError && <p role="alert" className="mt-3 text-sm text-destructive">{shownError.message}</p>}
        </div>

        <footer className="flex flex-wrap justify-end gap-2 border-t border-border px-5 py-4">
          {running ? (
            <Button variant="outline" onClick={() => void cancel()} disabled={!canCancel || cancelling}>Cancel generation</Button>
          ) : proposal ? (
            <>
              <Button variant="outline" onClick={close} disabled={accept.isPending}>Discard</Button>
              {needsPreview ? (
                <Button onClick={() => void generate()}>Generate again</Button>
              ) : (
                <Button onClick={approve} disabled={accept.isPending || invalid || !decisions.length}>
                  {accept.isPending ? "Adding…" : `Add ${decisions.length} ${decisions.length === 1 ? "prerequisite" : "prerequisites"}`}
                </Button>
              )}
            </>
          ) : (
            <>
              {needsSettings && <Link to="/settings" className="self-center rounded-sm px-2 text-sm font-semibold text-primary underline">Provider settings</Link>}
              <Button onClick={() => void generate()}>{error || cancelled ? "Try again" : "Generate"}</Button>
            </>
          )}
        </footer>
      </div>
    </dialog>
  );
}
