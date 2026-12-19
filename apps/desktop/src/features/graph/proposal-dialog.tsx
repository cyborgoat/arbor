import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { GitFork, Plus, RotateCw, X } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { RequestConfirmation, RequestDestinations } from "@/features/settings/request-confirmation";
import type { Node } from "@/lib/graph.gen";
import type { GraphProposal, ProposalDecision } from "@/lib/proposals.gen";
import { ProposalRequestError, proposals } from "@/lib/proposals-ipc";
import { graphQuery } from "./queries";
import { normalizeQuestion } from "./normalize-question";

interface Props {
  projectId: string;
  target: Node;
  running: boolean;
  onRunningChange: (running: boolean) => void;
  hasGoal: boolean;
  isRoot: boolean;
  nodes: Node[];
  onClose: () => void;
  onAccepted: (count: number) => void;
}

type ActiveRun = { id?: string; cancelRequested?: boolean };
type Draft = { question: string; choice: string };

export function ProposalDialog({ projectId, target, running, onRunningChange, hasGoal, isRoot, nodes, onClose, onAccepted }: Props) {
  const client = useQueryClient();
  const stagedId = useRef<string | null>(null);
  const active = useRef<ActiveRun | null>(null);
  const [proposal, setProposal] = useState<GraphProposal | null>(null);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [confirmAgain, setConfirmAgain] = useState(false);
  const [canCancel, setCanCancel] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [cancelled, setCancelled] = useState(false);

  const accept = useMutation({
    mutationFn: proposals.accept,
    onSuccess: async () => client.invalidateQueries({ queryKey: graphQuery(projectId).queryKey }),
  });

  useEffect(() => () => {
    const run = active.current;
    active.current = null;
    if (run?.id) void proposals.cancel(run.id).catch(() => {});
    if (stagedId.current) void proposals.discard(stagedId.current).catch(() => {});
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
    onRunningChange(true);
    setCancelled(false);
    setError(null);

    function finish() {
      active.current = null;
      onRunningChange(false);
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

  const disclosure = `Arbor will send this question${hasGoal ? " and the project’s learning goal" : ""} to your AI provider. You can review the suggestions before adding them.`;
  const shownError = accept.error ?? error;
  const reason = shownError instanceof ProposalRequestError ? shownError.reason : null;
  const needsSettings = reason?.code === "provider" && reason.detail === "notConfigured";
  const needsPreview = reason?.code === "stale" || reason?.code === "proposalNotFound";

  function approve() {
    if (!proposal || !decisions.length || invalid || accept.isPending) return;
    accept.mutate({ proposalId: proposal.id, decisions }, {
      onSuccess: (result) => {
        stagedId.current = null;
        onAccepted(result.acceptedCount);
      },
    });
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open) close(); }}>
      <DialogContent onInteractOutside={(event) => event.preventDefault()}>
        <DialogHeader className="flex-row items-center justify-between gap-3 space-y-0 bg-muted/20">
          <div className="flex items-center gap-2.5">
            <span className="grid size-8 place-items-center rounded-lg bg-accent text-primary">
              <GitFork className="size-4" aria-hidden="true" />
            </span>
            <DialogTitle>
              {isRoot ? "Generate questions" : "Expand question"}{!proposal && !running && "?"}
            </DialogTitle>
          </div>
          <Button variant="ghost" size="icon-sm" onClick={close} disabled={accept.isPending} aria-label="Close proposal">
            <X className="size-4" aria-hidden="true" />
          </Button>
        </DialogHeader>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          <p className="text-base font-medium wrap-anywhere text-foreground">
            {target.question}
          </p>

          {!proposal && !running && (
            <div className="mt-3 space-y-3">
              <p className="text-sm leading-relaxed text-muted-foreground">{disclosure}</p>
              <RequestDestinations />
            </div>
          )}

          {running && (
            <div className="mt-4 space-y-2.5">
              <div className="setup-progress h-1.5 overflow-hidden rounded-full bg-accent" role="progressbar" aria-label="Generating prerequisites">
                <div className="h-full w-2/5 rounded-full bg-primary" />
              </div>
              <p role="status" className="text-sm text-muted-foreground">
                {cancelling ? "Cancelling generation…" : "Generating prerequisites…"}
              </p>
            </div>
          )}

          {cancelled && <p role="status" className="mt-3 text-sm text-muted-foreground">Generation cancelled.</p>}

          {proposal && (
            <>
              <p className="mt-3 text-xs font-medium text-muted-foreground">
                Review the suggested prerequisites and choose which to add.
              </p>
              <ul className="mt-5 divide-y divide-divider">
                {proposal.suggestions.map((suggestion, index) => {
                  const draft = drafts[index];
                  if (!draft) return null;
                  const sameQuestion = nodes.some((node) =>
                    normalizeQuestion(node.question) === normalizeQuestion(draft.question));
                  const hasCandidates = suggestion.candidates.length > 0;
                  return (
                    <li
                      key={suggestion.id}
                      className={`grid gap-2.5 py-4 transition-opacity first:pt-0 last:pb-1 ${draft.choice === "skip" ? "opacity-70" : ""}`}
                    >
                      <Input
                        aria-label={`Suggested question ${index + 1}`}
                        aria-invalid={draft.choice === "create" && (sameQuestion || !normalizeQuestion(draft.question))}
                        maxLength={500}
                        value={draft.question}
                        disabled={accept.isPending || (draft.choice !== "create" && draft.choice !== "skip")}
                        onChange={(event) => changeDraft(index, { question: event.currentTarget.value })}
                      />
                      <p className="text-xs leading-relaxed text-muted-foreground wrap-anywhere">{suggestion.rationale}</p>
                      {draft.choice === "create" && sameQuestion && (
                        <p className="text-xs font-medium text-destructive">This question already exists in the project.</p>
                      )}
                      {hasCandidates && (
                        <ul className="space-y-1 rounded-lg bg-muted/60 px-2.5 py-2 text-xs text-muted-foreground">
                          {suggestion.candidates.map((candidate) => (
                            <li key={candidate.nodeId} className="flex flex-wrap items-center gap-1.5 wrap-anywhere">
                              <Badge variant={candidate.exact ? "destructive" : "muted"} className="px-2 py-0 text-[10px]">
                                {candidate.exact ? "Existing match" : "Similar"}
                              </Badge>
                              <span>{candidate.question}</span>
                              {!candidate.canReuse && <span className="text-muted-foreground/80">· Reuse unavailable</span>}
                            </li>
                          ))}
                        </ul>
                      )}
                      <div className="flex items-center gap-2.5 pt-0.5">
                        <Label className="shrink-0 text-xs text-muted-foreground">Action</Label>
                        <Select
                          value={draft.choice}
                          disabled={accept.isPending}
                          onValueChange={(value) => changeDraft(index, { choice: value })}
                        >
                          <SelectTrigger
                            aria-label={`Action for suggested question ${index + 1}`}
                            className="h-8 flex-1 text-xs"
                          >
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="create">Add new question</SelectItem>
                            {suggestion.candidates.filter((candidate) => candidate.canReuse).map((candidate) => (
                              <SelectItem key={candidate.nodeId} value={candidate.nodeId}>
                                Reuse: {candidate.question}
                              </SelectItem>
                            ))}
                            <SelectItem value="skip">Skip</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </li>
                  );
                })}
              </ul>
              {invalid && (
                <p role="status" className="mt-2.5 text-xs font-medium text-destructive">
                  Review empty questions, duplicates, or nodes chosen more than once.
                </p>
              )}
            </>
          )}
          {shownError && <p role="alert" className="mt-3 text-sm text-destructive">{shownError.message}</p>}
        </div>

        <DialogFooter>
          {running ? (
            <Button variant="outline" onClick={() => void cancel()} disabled={!canCancel || cancelling}>
              Cancel generation
            </Button>
          ) : proposal ? (
            <>
              <Button variant="outline" onClick={close} disabled={accept.isPending}>Discard</Button>
              {needsPreview ? (
                <Button onClick={() => setConfirmAgain(true)}><RotateCw aria-hidden="true" /> Generate again</Button>
              ) : (
                <Button onClick={approve} disabled={accept.isPending || invalid || !decisions.length}>
                  <Plus aria-hidden="true" />
                  {accept.isPending ? "Adding…" : `Add ${decisions.length} ${decisions.length === 1 ? "prerequisite" : "prerequisites"}`}
                </Button>
              )}
            </>
          ) : (
            <>
              {needsSettings && (
                <Button asChild variant="link" size="compact">
                  <Link to="/settings">Provider settings</Link>
                </Button>
              )}
              <Button variant="outline" onClick={close}>Cancel</Button>
              <Button onClick={() => void generate()}>
                {error || cancelled ? <RotateCw aria-hidden="true" /> : <GitFork aria-hidden="true" />}
                {error || cancelled ? "Try again" : "Generate questions"}
              </Button>
            </>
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
            onConfirm={() => { setConfirmAgain(false); void generate(); }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
