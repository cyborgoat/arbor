import { invoke, isTauri } from "@tauri-apps/api/core";
import type { CreateProjectInput, Project, ProjectError, ProjectSummary } from "./projects.gen";

interface ProjectCommands {
  create_project: { args: { input: CreateProjectInput }; result: Project };
  list_projects: { args: undefined; result: ProjectSummary[] };
  get_project: { args: { id: string }; result: Project };
}

const messages: Record<ProjectError, string> = {
  invalidTitle: "Enter a topic or question of up to 160 characters.",
  invalidGoal: "Use 1,000 characters or fewer for the learning goal.",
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
  create: (input: CreateProjectInput) => call("create_project", { input }),
  list: () => call("list_projects", undefined),
  get: (id: string) => call("get_project", { id }),
};
