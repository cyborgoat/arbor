import { afterEach, describe, expect, it } from "vitest";
import {
  beginStudyGuidePending,
  endStudyGuidePending,
  getStudyGuidePending,
  getStudyGuidePendingSnapshot,
  subscribeStudyGuidePending,
} from "./study-guide-pending";

afterEach(() => {
  for (const [nodeId, entry] of getStudyGuidePendingSnapshot()) {
    endStudyGuidePending(nodeId, entry.runId);
  }
});

describe("study-guide-pending", () => {
  it("tracks and clears in-flight generation per node", () => {
    const entry = { projectId: "p1", nodeId: "n1", runId: "r1" };
    beginStudyGuidePending(entry);
    expect(getStudyGuidePending("n1")).toEqual({ ...entry, status: "Preparing…" });
    endStudyGuidePending("n1", "r1");
    expect(getStudyGuidePending("n1")).toBeUndefined();
  });

  it("allows parallel nodes but keeps the original run for shared nodes", () => {
    const first = { projectId: "p1", nodeId: "n1", runId: "r1" };
    expect(beginStudyGuidePending(first)).toBe(true);
    expect(beginStudyGuidePending({ ...first, projectId: "p2", runId: "r2" })).toBe(false);
    expect(beginStudyGuidePending({ ...first, nodeId: "n2", runId: "r3" })).toBe(true);
    expect(getStudyGuidePending("n1")?.runId).toBe("r1");
    endStudyGuidePending("n1", "r1");
    expect(getStudyGuidePending("n2")?.runId).toBe("r3");
  });

  it("ignores end for a mismatched run id", () => {
    beginStudyGuidePending({ projectId: "p1", nodeId: "n1", runId: "r1" });
    endStudyGuidePending("n1", "other");
    expect(getStudyGuidePending("n1")?.runId).toBe("r1");
  });

  it("notifies subscribers with a new snapshot", () => {
    let calls = 0;
    const unsubscribe = subscribeStudyGuidePending(() => {
      calls += 1;
    });
    const before = getStudyGuidePendingSnapshot();
    beginStudyGuidePending({ projectId: "p1", nodeId: "n1", runId: "r1" });
    const after = getStudyGuidePendingSnapshot();
    expect(calls).toBe(1);
    expect(after).not.toBe(before);
    unsubscribe();
  });
});
