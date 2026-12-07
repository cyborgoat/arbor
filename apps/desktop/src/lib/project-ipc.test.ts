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
    const summary: ProjectSummary = { id: "project-id", title: input.title, updatedAt: timestamp, setupPending: false };
    const project: Project = {
      ...summary,
      goal: input.goal,
      root: { id: "root-id", question: input.title },
      createdAt: timestamp,
    };
    vi.mocked(invoke).mockResolvedValue(project);
    await expect(projects.create(input)).resolves.toEqual(project);
    expect(invoke).toHaveBeenCalledWith("create_project", { input });

    await projects.get(project.id);
    expect(invoke).toHaveBeenCalledWith("get_project", { id: project.id });

    vi.mocked(invoke).mockResolvedValue([summary]);
    await expect(projects.list()).resolves.toEqual([summary]);
    expect(invoke).toHaveBeenCalledWith("list_projects", undefined);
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
