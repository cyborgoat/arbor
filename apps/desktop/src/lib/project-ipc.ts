import { invoke, isTauri } from "@tauri-apps/api/core";
import type {
  CreateProjectInput,
  Project,
  ProjectError,
  ProjectSummary,
  UpdateProjectInput,
} from "./projects.gen";
import type { ProjectSetup } from "./setup.gen";

interface ProjectCommands {
  create_project: { args: { input: CreateProjectInput; guided?: boolean }; result: Project };
  list_projects: { args: undefined; result: ProjectSummary[] };
  get_project: { args: { id: string }; result: Project };
  update_project: { args: { input: UpdateProjectInput }; result: Project };
  set_project_pinned: { args: { id: string; pinned: boolean }; result: ProjectSummary };
  delete_project: { args: { id: string }; result: void };
  get_project_setup: { args: { projectId: string }; result: ProjectSetup };
  finish_project_setup: { args: { projectId: string; manual: boolean }; result: Project };
}

const messages: Record<ProjectError, string> = {
  invalidTitle: "Enter a topic or question of up to 160 characters.",
  invalidGoal: "Use 1,000 characters or fewer for the learning goal.",
  setupIncomplete: "Save an answer for every question you kept before opening the learning map.",
  notFound: "This project could not be found.",
  storage: "Arbor couldn’t access your project data. Try again.",
};

async function call<Command extends keyof ProjectCommands>(
  command: Command,
  args: ProjectCommands[Command]["args"],
): Promise<ProjectCommands[Command]["result"]> {
  if (!isTauri()) {
    throw new Error("Open the Arbor desktop app to use your projects.");
  }

  try {
    return await invoke<ProjectCommands[Command]["result"]>(command, args);
  } catch (error) {
    if (typeof error === "string" && Object.hasOwn(messages, error)) {
      throw new Error(messages[error as ProjectError], { cause: error });
    }
    throw new Error("Arbor couldn’t complete this request. Try again.", { cause: error });
  }
}

export const projects = {
  create: (input: CreateProjectInput, guided?: boolean) => call("create_project", { input, guided }),
  list: () => call("list_projects", undefined),
  get: (id: string) => call("get_project", { id }),
  update: (input: UpdateProjectInput) => call("update_project", { input }),
  setPinned: (id: string, pinned: boolean) => call("set_project_pinned", { id, pinned }),
  remove: (id: string) => call("delete_project", { id }),
  getSetup: (projectId: string) => call("get_project_setup", { projectId }),
  finishSetup: (projectId: string, manual: boolean) => call("finish_project_setup", { projectId, manual }),
};
