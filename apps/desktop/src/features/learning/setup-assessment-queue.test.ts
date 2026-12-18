import { expect, it } from "vitest";
import { runSetupAssessments } from "./setup-assessment-queue";

it("runs three confirmed assessments at once and reuses an available slot", async () => {
  const items = ["a", "b", "c", "d", "e"].map((nodeId) => ({ nodeId, answerRevision: 1 }));
  const started: string[] = [];
  let release!: () => void;
  const blocked = new Promise<void>((resolve) => { release = resolve; });
  const run = runSetupAssessments(items, async ({ nodeId }) => {
    started.push(nodeId);
    if (nodeId !== "b") await blocked;
  });
  expect(started).toEqual(["a", "b", "c"]);
  await Promise.resolve();
  expect(started).toEqual(["a", "b", "c", "d"]);
  release();
  await run;
  expect(started).toEqual(["a", "b", "c", "d", "e"]);
});
