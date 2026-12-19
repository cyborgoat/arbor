import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";
import { clearGenerationHistory, getGenerationHistory } from "@/features/learning/generation-history";
import { beginStudyGuidePending, endStudyGuidePending, getStudyGuidePending } from "@/features/learning/study-guide-pending";
import type { ProposalEvent } from "@/lib/proposals.gen";
import { proposals } from "@/lib/proposals-ipc";
import {
  cancelQuestions, finishReview, generateQuestions, getQuestionTasks, questionAction, removeQuestionTarget, resolveSuggestion, saveQuestionDrafts,
} from "./question-generation";

const target = { projectId: "p", nodeId: "a", question: "What is gravity?" };
const ready: ProposalEvent = {
  type: "ready",
  proposal: {
    id: "preview",
    suggestions: [
      { id: "1", question: "What is mass?", rationale: "First step", candidates: [] },
      { id: "2", question: "What is force?", rationale: "Second step", candidates: [
        { nodeId: "b", question: "What is force?", exact: true, canReuse: true },
      ] },
    ],
  },
};
const cancelled: ProposalEvent = { type: "failed", error: { code: "provider", detail: "cancelled" } };
let receive: (event: ProposalEvent) => void;

beforeEach(() => {
  vi.spyOn(proposals, "start").mockImplementation(async (_, onEvent) => {
    receive = onEvent;
    return "native";
  });
  vi.spyOn(proposals, "cancel").mockResolvedValue();
  vi.spyOn(proposals, "discard").mockResolvedValue();
  vi.spyOn(proposals, "accept").mockRejectedValue(new Error("Requires review"));
});

afterEach(() => {
  for (const [, callback] of vi.mocked(proposals.start).mock.calls) callback(cancelled);
  for (const review of getQuestionTasks().reviews) finishReview(review.runId, { outcome: "discarded" });
  endStudyGuidePending("a", "guide", { outcome: "cancelled" });
  clearGenerationHistory("p");
  clearGenerationHistory("other");
  vi.restoreAllMocks();
});

describe("question generation in Activity", () => {
  it("preserves edits and counts graph approvals when the rest are skipped", async () => {
    await generateQuestions(target);
    receive(ready);
    const { runId, drafts } = getQuestionTasks().reviews[0];
    const edited = { ...drafts[1], question: "How is force measured?" };
    saveQuestionDrafts(runId, [drafts[0], edited, { ...drafts[0], id: "3" }]);
    resolveSuggestion(runId, "3");
    expect(getQuestionTasks().reviews[0]).toMatchObject({ proposalId: "preview", added: 0, drafts: [drafts[0], edited] });
    resolveSuggestion(runId, "1", "remaining");
    expect(getQuestionTasks().reviews[0]).toMatchObject({ proposalId: "remaining", added: 1, drafts: [edited] });
    expect(getGenerationHistory("p")).toHaveLength(0);
    finishReview(runId, { outcome: "discarded" });
    expect(getGenerationHistory("p")).toMatchObject([{ outcome: "added", count: 1 }]);
  });

  it("shares history with guides but keeps reviews and edits until an explicit decision", async () => {
    beginStudyGuidePending({ ...target, runId: "guide" });
    await generateQuestions(target);
    expect(getStudyGuidePending("a")).toBeDefined();
    expect(questionAction(getQuestionTasks(), "p", "a", false).label).toBe("Generating questions…");
    await generateQuestions(target);
    expect(proposals.start).toHaveBeenCalledTimes(1);
    receive(ready);
    const review = getQuestionTasks().reviews[0];
    expect(review.drafts.map((draft) => draft.accepted)).toEqual([true, false]);
    expect(proposals.accept).not.toHaveBeenCalled();
    expect(getQuestionTasks().running).toHaveLength(0);
    await generateQuestions(target);
    expect(proposals.start).toHaveBeenCalledTimes(1);
    expect(questionAction(getQuestionTasks(), "other", "a", true).label).toBe("Generate questions");
    const edits = review.drafts.map((draft) => ({ ...draft, accepted: false }));
    saveQuestionDrafts(review.runId, edits);
    clearGenerationHistory("p");
    const reopened = questionAction(getQuestionTasks(), "p", "a", false);
    expect(reopened.label).toBe("Review questions");
    expect(reopened.review?.drafts).toEqual(edits);
    endStudyGuidePending("a", "guide", { outcome: "ready", fileId: "file" });
    finishReview(review.runId, { outcome: "added", count: 1 });
    expect(getGenerationHistory("p")).toMatchObject([
      { kind: "questions", outcome: "added", count: 1 },
      { kind: "guide", outcome: "ready" },
    ]);
    expect(getGenerationHistory("p")[0]).not.toHaveProperty("drafts");
    expect(getQuestionTasks().reviews).toHaveLength(0);
  });

  it("keeps parallel runs and their completion toasts independent across nodes and projects", async () => {
    const success = vi.spyOn(toast, "success");
    const second = { ...target, nodeId: "b", question: "What is inertia?" };
    const shared = { ...target, projectId: "other" };
    vi.mocked(proposals.start).mockImplementation(async (input) => input.projectId + input.targetNodeId);
    await Promise.all([generateQuestions(target), generateQuestions(second), generateQuestions(shared)]);
    const [first, next, other] = vi.mocked(proposals.start).mock.calls;
    expect(getQuestionTasks().running).toHaveLength(3);
    expect(questionAction(getQuestionTasks(), "p", "c", false).disabled).toBe(false);
    expect(questionAction(getQuestionTasks(), "p", "a", false).disabled).toBe(true);
    const id = questionAction(getQuestionTasks(), "p", "a", false).running!.runId;
    await cancelQuestions(id);
    expect(proposals.cancel).toHaveBeenCalledExactlyOnceWith("pa");
    expect(questionAction(getQuestionTasks(), "p", "b", false).running?.cancelling).toBe(false);
    next[1](ready);
    expect(success).toHaveBeenCalledWith("Questions ready to review in Activity", { description: second.question });
    expect(questionAction(getQuestionTasks(), "p", "b", false).disabled).toBe(false);
    first[1](cancelled);
    expect(getQuestionTasks().running).toMatchObject([shared]);
    other[1](ready);
    expect(getQuestionTasks().reviews.map((run) => run.projectId)).toEqual(["other", "p"]);
    expect(getGenerationHistory("p")[0].outcome).toBe("cancelled");
    expect(getGenerationHistory("other")).toHaveLength(0);
  });

  it("keeps both previews when two requests complete out of order", async () => {
    await generateQuestions(target);
    const first = receive;
    await generateQuestions({ ...target, nodeId: "b" });
    receive(ready);
    first(ready);
    expect(getQuestionTasks().reviews.map((review) => review.nodeId)).toEqual(["a", "b"]);
    finishReview(getQuestionTasks().reviews[1].runId, { outcome: "added", count: 1 });
    expect(getQuestionTasks().reviews).toMatchObject([{ nodeId: "a" }]);
  });

  it("handles cancellation before the native ID arrives and discards a racing preview", async () => {
    const starting = generateQuestions(target);
    const id = getQuestionTasks().running[0].runId;
    void cancelQuestions(id);
    await starting;
    await cancelQuestions(id);
    expect(proposals.cancel).toHaveBeenCalledExactlyOnceWith("native");
    receive(ready);
    expect(proposals.discard).toHaveBeenCalledWith("preview");
    expect(getQuestionTasks().reviews).toHaveLength(0);
    expect(getGenerationHistory("p")[0].outcome).toBe("cancelled");
  });

  it("can retry a failure and ignores late callbacks and cancellation from an earlier run", async () => {
    await generateQuestions(target);
    const first = getQuestionTasks().running[0];
    const earlier = receive;
    receive({ type: "failed", error: { code: "provider", detail: "notConfigured" } });
    expect(getGenerationHistory("p")[0]).toMatchObject({ outcome: "failed", needsSettings: true });
    await generateQuestions(target);
    earlier(ready);
    await cancelQuestions(first.runId);
    expect(getQuestionTasks().running[0]?.cancelling).toBe(false);
    expect(proposals.cancel).not.toHaveBeenCalled();
    receive(cancelled);
    expect(getGenerationHistory("p").map((run) => run.outcome)).toEqual(["cancelled", "failed"]);
  });

  it("handles a rejected start and a terminal event before the start response", async () => {
    vi.mocked(proposals.start).mockRejectedValueOnce(new Error("Offline"));
    await generateQuestions(target);
    expect(getGenerationHistory("p")[0]).toMatchObject({ outcome: "failed", message: "Offline" });
    const starting = generateQuestions(target);
    receive(ready);
    await starting;
    expect(getQuestionTasks().running).toHaveLength(0);
    expect(getQuestionTasks().reviews).toHaveLength(1);
    clearGenerationHistory("p");
    expect(getQuestionTasks().reviews).toHaveLength(1);
    removeQuestionTarget("other", "a");
    expect(proposals.discard).not.toHaveBeenCalled();
    removeQuestionTarget("p", "a");
    expect(proposals.discard).toHaveBeenCalledWith("preview");
    expect(getQuestionTasks().reviews).toHaveLength(0);
  });

  it("does not recreate a deleted target’s review if cancellation fails", async () => {
    await generateQuestions(target);
    vi.mocked(proposals.cancel).mockRejectedValueOnce(new Error("Unavailable"));
    removeQuestionTarget("p", "a");
    await Promise.resolve();
    receive(ready);
    expect(proposals.discard).toHaveBeenCalledWith("preview");
    expect(getQuestionTasks()).toEqual({ running: [], reviews: [] });
    expect(getGenerationHistory("p")).toHaveLength(0);
  });

  it("restores the cancel action when IPC fails", async () => {
    await generateQuestions(target);
    vi.mocked(proposals.cancel).mockRejectedValueOnce(new Error("Unavailable"));
    await cancelQuestions(getQuestionTasks().running[0].runId);
    expect(getQuestionTasks().running[0]?.cancelling).toBe(false);
    receive(ready);
    expect(getQuestionTasks().reviews).toHaveLength(1);
  });
});
