import { useSyncExternalStore } from "react";
import { toast } from "sonner";
import { recordGeneration, type GenerationRun, type QuestionOutcome } from "@/features/learning/generation-history";
import type { ProposalEvent } from "@/lib/proposals.gen";
import { ProposalRequestError, proposals } from "@/lib/proposals-ipc";
import { questionDraft, type QuestionDraft } from "./question-review";

export type QuestionReview = GenerationRun & { proposalId: string; drafts: QuestionDraft[]; added: number };
type RunningQuestions = GenerationRun & { providerRunId?: string; cancelling: boolean; removed?: boolean };

type QuestionTasks = {
  running: readonly RunningQuestions[];
  reviews: readonly QuestionReview[];
};

let tasks: QuestionTasks = { running: [], reviews: [] };
const listeners = new Set<() => void>();

function publish(next: QuestionTasks) {
  tasks = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getQuestionTasks() {
  return tasks;
}

export function useQuestionTasks() {
  return useSyncExternalStore(subscribe, getQuestionTasks);
}

function active(runId: string) {
  return tasks.running.find((entry) => entry.runId === runId);
}

function updateRun(runId: string, changes: Partial<RunningQuestions>) {
  publish({ ...tasks, running: tasks.running.map((entry) =>
    entry.runId === runId ? { ...entry, ...changes } : entry) });
}

function complete(runId: string, review?: QuestionReview) {
  publish({
    running: tasks.running.filter((entry) => entry.runId !== runId),
    reviews: review ? [review, ...tasks.reviews] : tasks.reviews,
  });
}

function finish({ projectId, nodeId, runId, question }: GenerationRun, result: QuestionOutcome) {
  recordGeneration({ kind: "questions", projectId, nodeId, runId, question, ...result });
}

function fail(run: GenerationRun, error: unknown) {
  const current = active(run.runId);
  if (!current) return;
  complete(run.runId);
  if (current.removed) return;
  const reason = error instanceof ProposalRequestError ? error.reason : null;
  if (reason?.code === "provider" && reason.detail === "cancelled") {
    finish(run, { outcome: "cancelled" });
    return;
  }
  const message = error instanceof Error ? error.message : "Arbor couldn’t generate questions.";
  const needsSettings = reason?.code === "provider" && reason.detail === "notConfigured";
  finish(run, { outcome: "failed", message, needsSettings });
  toast.error(message, { description: run.question });
}

export async function generateQuestions(target: Omit<GenerationRun, "runId">) {
  if (findRunning(tasks, target.projectId, target.nodeId) || findReview(tasks, target.projectId, target.nodeId)) return;
  const run = { ...target, runId: crypto.randomUUID() };
  publish({ ...tasks, running: [{ ...run, cancelling: false }, ...tasks.running] });

  function receive(event: ProposalEvent) {
    const current = active(run.runId);
    if (!current) return;
    if (event.type === "failed") {
      fail(run, new ProposalRequestError(event.error));
      return;
    }
    const { proposal } = event;
    const { cancelling, removed } = current;
    if (cancelling || removed) {
      complete(run.runId);
      if (!removed) finish(run, { outcome: "cancelled" });
      void proposals.discard(proposal.id).catch(() => toast.error("Couldn’t discard the cancelled preview."));
      return;
    }
    complete(run.runId, { ...run, proposalId: proposal.id, added: 0, drafts: proposal.suggestions.map(questionDraft) });
    toast.success("Questions ready to review in Activity", { description: run.question });
  }

  try {
    const providerRunId = await proposals.start({ projectId: run.projectId, targetNodeId: run.nodeId }, receive);
    // The terminal channel event can arrive before the start command returns.
    const current = active(run.runId);
    if (!current) return;
    updateRun(run.runId, { providerRunId });
    if (current.cancelling) await sendCancellation(run.runId, providerRunId);
  } catch (error) {
    fail(run, error);
  }
}

async function sendCancellation(runId: string, providerRunId: string) {
  try {
    await proposals.cancel(providerRunId);
  } catch (error) {
    if (!active(runId)) return;
    updateRun(runId, { cancelling: false });
    toast.error(error instanceof Error ? error.message : "Couldn’t cancel question generation.");
  }
}

export async function cancelQuestions(runId: string) {
  const current = active(runId);
  if (!current || current.cancelling) return;
  updateRun(runId, { cancelling: true });
  if (current.providerRunId) await sendCancellation(runId, current.providerRunId);
}

export function saveQuestionDrafts(runId: string, drafts: QuestionDraft[]) {
  publish({ ...tasks, reviews: tasks.reviews.map((review) =>
    review.runId === runId ? { ...review, drafts } : review) });
}

export function resolveSuggestion(runId: string, suggestionId: string, remainingProposalId?: string) {
  const reviews = tasks.reviews.map((review) => {
    if (review.runId !== runId) return review;
    return {
      ...review,
      proposalId: remainingProposalId ?? review.proposalId,
      added: review.added + (remainingProposalId ? 1 : 0),
      drafts: review.drafts.filter((draft) => draft.id !== suggestionId),
    };
  });
  publish({ ...tasks, reviews });
}

export function finishReview(runId: string, result: Extract<QuestionOutcome, { outcome: "added" | "discarded" }>) {
  const review = tasks.reviews.find((entry) => entry.runId === runId);
  if (!review) return;
  publish({ ...tasks, reviews: tasks.reviews.filter((entry) => entry !== review) });
  const count = review.added + (result.outcome === "added" ? result.count : 0);
  finish(review, count ? { outcome: "added", count } : { outcome: "discarded" });
}

export function removeQuestionTarget(projectId: string, nodeId?: string) {
  const matches = (run: GenerationRun) => run.projectId === projectId && (!nodeId || run.nodeId === nodeId);
  for (const running of tasks.running.filter(matches)) {
    updateRun(running.runId, { removed: true });
    void cancelQuestions(running.runId);
  }
  for (const review of tasks.reviews.filter(matches)) {
    finishReview(review.runId, { outcome: "discarded" });
    // Deleting an entire project already cascades to its proposals.
    if (nodeId) void proposals.discard(review.proposalId).catch(() => toast.error("Couldn’t discard the preview."));
  }
}

export function findRunning(tasks: QuestionTasks, projectId: string, nodeId: string) {
  return tasks.running.find((entry) => entry.projectId === projectId && entry.nodeId === nodeId);
}

export function findReview(tasks: QuestionTasks, projectId: string, nodeId: string) {
  return tasks.reviews.find((entry) => entry.projectId === projectId && entry.nodeId === nodeId);
}

export function questionAction(tasks: QuestionTasks, projectId: string, nodeId: string, isRoot: boolean) {
  const review = findReview(tasks, projectId, nodeId);
  const running = findRunning(tasks, projectId, nodeId);
  const label = review ? "Review questions"
    : running?.cancelling ? "Cancelling…"
    : running ? "Generating questions…"
    : isRoot ? "Generate questions" : "Expand question";
  return { review, running, label, disabled: Boolean(running) };
}

export type QuestionAction = ReturnType<typeof questionAction>;
