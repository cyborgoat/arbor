import { QueryClient } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { clearGenerationHistory } from "@/features/learning/generation-history";
import { beginStudyGuidePending, endStudyGuidePending, getStudyGuidePending } from "@/features/learning/study-guide-pending";
import { proposals } from "@/lib/proposals-ipc";
import { generateQuestions, getQuestionTasks } from "./question-generation";
import { protectUnsavedEdits, type CloseChoice } from "./unsaved-edits";

type CloseHandler = (event: { preventDefault: () => void }) => Promise<void>;
const main = vi.hoisted(() => ({
  minimize: vi.fn(async () => {}),
  onCloseRequested: vi.fn<(handler: CloseHandler) => Promise<() => void>>(),
}));
vi.mock("@tauri-apps/api/core", async (importOriginal) => ({
  ...await importOriginal<typeof import("@tauri-apps/api/core")>(),
  isTauri: () => true,
}));
vi.mock("@tauri-apps/api/window", () => ({ getCurrentWindow: () => main }));

const target = { projectId: "p", nodeId: "n", question: "What is mass?" };
async function setup() {
  const ask = vi.fn<() => Promise<CloseChoice>>();
  await protectUnsavedEdits(new QueryClient(), ask);
  const handler = main.onCloseRequested.mock.calls[0][0];
  async function close() {
    const preventDefault = vi.fn();
    await handler({ preventDefault });
    return preventDefault.mock.calls.length > 0;
  }
  return { ask, close };
}

afterEach(() => {
  endStudyGuidePending("n", "guide", { outcome: "cancelled" });
  clearGenerationHistory("p");
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe("closing Arbor during background generation", () => {
  it("can cancel closing or minimize without interrupting generation, then quit explicitly", async () => {
    const { ask, close } = await setup();
    beginStudyGuidePending({ ...target, runId: "guide" });
    ask.mockResolvedValueOnce("cancel").mockResolvedValueOnce("minimize").mockResolvedValueOnce("quit");
    expect(await close()).toBe(true);
    expect(main.minimize).not.toHaveBeenCalled();
    expect(await close()).toBe(true);
    expect(main.minimize).toHaveBeenCalledTimes(1);
    expect(getStudyGuidePending("n")?.runId).toBe("guide");
    expect(await close()).toBe(false);
  });

  it("prompts once for overlapping question tasks and resumes normal closing when idle", async () => {
    const { ask, close } = await setup();
    const start = vi.spyOn(proposals, "start").mockResolvedValueOnce("first").mockResolvedValueOnce("second");
    await Promise.all([generateQuestions(target), generateQuestions({ ...target, nodeId: "other" })]);
    ask.mockResolvedValue("minimize");
    expect(await close()).toBe(true);
    expect(getQuestionTasks().running).toHaveLength(2);
    for (const [, receive] of start.mock.calls) {
      receive({ type: "failed", error: { code: "provider", detail: "cancelled" } });
    }
    expect(await close()).toBe(false);
    expect(ask).toHaveBeenCalledTimes(1);
  });
});
