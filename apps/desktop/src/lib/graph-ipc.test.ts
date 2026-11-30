import { invoke, isTauri } from "@tauri-apps/api/core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createEdge, deleteEdge, updateNode } from "./graph-ipc";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(), isTauri: vi.fn() }));

describe("graph IPC", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(isTauri).mockReturnValue(true);
  });

  it("sends related link creation and deletion to the native host", async () => {
    const input = { projectId: "project", fromNodeId: "source", toNodeId: "target", edgeType: "related" } as const;
    await createEdge(input);
    expect(invoke).toHaveBeenCalledWith("create_edge", { input });

    await deleteEdge(input.projectId, "edge");
    expect(invoke).toHaveBeenCalledWith("delete_edge", { projectId: input.projectId, edgeId: "edge" });
  });

  it("converts cycle and note validation errors to readable messages", async () => {
    vi.mocked(invoke).mockRejectedValueOnce("cycleDetected").mockRejectedValueOnce("invalidNotes");
    await expect(createEdge({ projectId: "project", fromNodeId: "source", toNodeId: "target", edgeType: "prerequisite" }))
      .rejects.toThrow("This link would create a prerequisite cycle.");
    await expect(updateNode({ nodeId: "source", question: null, notes: "Draft" }))
      .rejects.toThrow("Use 50,000 characters or fewer for notes.");
  });
});
