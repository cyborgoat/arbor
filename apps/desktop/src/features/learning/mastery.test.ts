import { describe, expect, it } from "vitest";
import { projectProgress } from "./mastery";

describe("project progress", () => {
  it("counts Applied and Transferred equally and rounds to a whole percent", () => {
    const nodes = [0, 1, 2, 2, 3, 4].map((masteryLevel) => ({ masteryLevel }));
    expect(projectProgress(nodes)).toEqual({
      completed: 2, total: 6, percent: 33, counts: [1, 1, 2, 1, 1],
    });
  });

  it("uses the displayed level after an override or reset", () => {
    const node = { masteryLevel: 3, manualMasteryLevel: 3, assessedMasteryLevel: 2 };
    expect(projectProgress([node]).percent).toBe(100);
    const reset = { ...node, masteryLevel: node.assessedMasteryLevel, manualMasteryLevel: null };
    expect(projectProgress([reset]).percent).toBe(0);
    expect(projectProgress([]).percent).toBe(0);
  });
});
