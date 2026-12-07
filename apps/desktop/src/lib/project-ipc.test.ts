import { invoke, isTauri } from "@tauri-apps/api/core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { projects } from "./project-ipc";
import type { Project, ProjectSummary } from "./projects.gen";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(), isTauri: vi.fn() }));

describe("project IPC", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(isTauri).mockReturnValue(true);
  });

  it("sends the expected command arguments", async () => {
    const input = { title: "How do tides work?", goal: null };
    const timestamp = "2026-11-29T00:00:00.000Z";
    const summary: ProjectSummary = {
      id: "project-id",
      title: input.title,
      goal: input.goal,
      pinned: false,
      nodeCount: 1,
      updatedAt: timestamp,
      setupPending: false,
    };
    const project: Project = {
      id: summary.id,
      title: summary.title,
      goal: summary.goal,
      pinned: summary.pinned,
      root: { id: "root-id", question: input.title },
      createdAt: timestamp,
      updatedAt: timestamp,
      setupPending: false,
    };
    vi.mocked(invoke).mockResolvedValue(project);
    await expect(projects.create(input)).resolves.toEqual(project);
    expect(invoke).toHaveBeenCalledWith("create_project", { input });

    await projects.get(project.id);
    expect(invoke).toHaveBeenCalledWith("get_project", { id: project.id });

    const updateInput = { id: project.id, title: "Updated tides", goal: "Explain lunar pull" };
    await projects.update(updateInput);
    expect(invoke).toHaveBeenCalledWith("update_project", { input: updateInput });

    vi.mocked(invoke).mockResolvedValue({ ...summary, pinned: true });
    await projects.setPinned(project.id, true);
    expect(invoke).toHaveBeenCalledWith("set_project_pinned", { id: project.id, pinned: true });

    vi.mocked(invoke).mockResolvedValue([summary]);
    await expect(projects.list()).resolves.toEqual([summary]);
    expect(invoke).toHaveBeenCalledWith("list_projects", undefined);

    vi.mocked(invoke).mockResolvedValue(undefined);
    await projects.remove(project.id);
    expect(invoke).toHaveBeenCalledWith("delete_project", { id: project.id });
  });

  it("converts native errors to readable messages", async () => {
    vi.mocked(invoke).mockRejectedValue("notFound");
    await expect(projects.get("gone")).rejects.toThrow("could not be found");
  });

  it("requires the native host", async () => {
    vi.mocked(isTauri).mockReturnValue(false);
    await expect(projects.list()).rejects.toThrow("desktop app");
    expect(invoke).not.toHaveBeenCalled();
  });
});
