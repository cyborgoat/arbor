import { afterEach, describe, expect, it } from "vitest";
import { clearGenerationHistory, getGenerationHistory } from "./generation-history";
import {
  beginStudyGuidePending,
  endStudyGuidePending,
  getStudyGuidePending,
  getStudyGuidePendingSnapshot,
  subscribeStudyGuidePending,
  updateStudyGuidePendingStatus,
} from "./study-guide-pending";

afterEach(() => {
  for (const [nodeId, entry] of getStudyGuidePendingSnapshot()) {
    endStudyGuidePending(nodeId, entry.runId, { outcome: "cancelled" });
  }
  for (const project of ["p", "p1", "p2"]) clearGenerationHistory(project);
});

describe("study-guide-pending", () => {
  it("tracks and clears in-flight generation per node", () => {
    const entry = { projectId: "p1", question: "Gravity?", nodeId: "n1", runId: "r1" };
    beginStudyGuidePending(entry);
    expect(getStudyGuidePending("n1")).toEqual({ ...entry, status: "Preparing…" });
    endStudyGuidePending("n1", "r1", { outcome: "cancelled" });
    expect(getStudyGuidePending("n1")).toBeUndefined();
  });

  it("allows parallel nodes but keeps the original run for shared nodes", () => {
    const first = { projectId: "p1", question: "Gravity?", nodeId: "n1", runId: "r1" };
    expect(beginStudyGuidePending(first)).toBe(true);
    expect(beginStudyGuidePending({ ...first, projectId: "p2", runId: "r2" })).toBe(false);
    expect(beginStudyGuidePending({ ...first, nodeId: "n2", runId: "r3" })).toBe(true);
    updateStudyGuidePendingStatus("n1", "r1", { type: "generating" });
    expect(getStudyGuidePending("n1")?.status).toBe("Generating study guide…");
    expect(getStudyGuidePending("n2")?.status).toBe("Preparing…");
    expect(getStudyGuidePending("n1")?.runId).toBe("r1");
    endStudyGuidePending("n1", "r1", { outcome: "cancelled" });
    expect(getStudyGuidePending("n2")?.runId).toBe("r3");
  });

  it("keeps streamed summaries scoped to the current run and clears a rejected draft on retry", () => {
    beginStudyGuidePending({ projectId: "p", question: "A?", nodeId: "a", runId: "first" });
    beginStudyGuidePending({ projectId: "p", question: "B?", nodeId: "b", runId: "second" });
    const preview = { type: "preview", summary: "An early explanation." } as const;
    updateStudyGuidePendingStatus("a", "first", preview);
    updateStudyGuidePendingStatus("b", "first", preview);
    expect(getStudyGuidePending("a")?.summary).toBe(preview.summary);
    expect(getStudyGuidePending("b")?.summary).toBeUndefined();
    updateStudyGuidePendingStatus("a", "first", { type: "generating" });
    expect(getStudyGuidePending("a")?.summary).toBeUndefined();
  });

  it("ignores end for a mismatched run id", () => {
    beginStudyGuidePending({ projectId: "p1", question: "Gravity?", nodeId: "n1", runId: "r1" });
    endStudyGuidePending("n1", "other", { outcome: "cancelled" });
    expect(getGenerationHistory("p1")).toHaveLength(0);
    expect(getStudyGuidePending("n1")?.runId).toBe("r1");
  });

  it("notifies subscribers with a new snapshot", () => {
    let calls = 0;
    const unsubscribe = subscribeStudyGuidePending(() => {
      calls += 1;
    });
    const before = getStudyGuidePendingSnapshot();
    beginStudyGuidePending({ projectId: "p1", question: "Gravity?", nodeId: "n1", runId: "r1" });
    const after = getStudyGuidePendingSnapshot();
    expect(calls).toBe(1);
    expect(after).not.toBe(before);
    unsubscribe();
  });

  it("keeps project results separate and clearing history leaves active runs alone", () => {
    const a = { projectId: "p1", nodeId: "a", question: "A?", runId: "1" };
    beginStudyGuidePending(a);
    beginStudyGuidePending({ ...a, nodeId: "b", runId: "2" });
    beginStudyGuidePending({ ...a, projectId: "p2", nodeId: "c", runId: "3" });
    endStudyGuidePending("c", "3", { outcome: "cancelled" });
    endStudyGuidePending("a", "1", { outcome: "failed", message: "Timeout" });
    beginStudyGuidePending({ ...a, runId: "4" });
    endStudyGuidePending("a", "1", { outcome: "cancelled" });
    endStudyGuidePending("a", "4", { outcome: "ready", fileId: "file" });
    expect(getGenerationHistory("p1")).toEqual([
      { ...a, kind: "guide", runId: "4", outcome: "ready", fileId: "file" },
      { ...a, kind: "guide", outcome: "failed", message: "Timeout" },
    ]);
    clearGenerationHistory("p1");
    expect(getGenerationHistory("p1")).toHaveLength(0);
    expect(getGenerationHistory("p2")[0].outcome).toBe("cancelled");
    expect(getStudyGuidePending("b")?.runId).toBe("2");
  });

  it("retains only the last 20 results without storing preview text", () => {
    for (let i = 0; i < 21; i++) {
      const runId = String(i);
      beginStudyGuidePending({ projectId: "p", nodeId: "a", question: "A?", runId });
      updateStudyGuidePendingStatus("a", runId, { type: "preview", summary: "Draft" });
      endStudyGuidePending("a", runId, { outcome: "cancelled" });
    }
    const history = getGenerationHistory("p");
    expect(history).toHaveLength(20);
    expect(history[0].runId).toBe("20");
    expect(history[0]).not.toHaveProperty("summary");
    expect(history.at(-1)?.runId).toBe("1");
  });
});
