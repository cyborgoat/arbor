import { invoke, isTauri } from "@tauri-apps/api/core";
import type { SyncReport } from "./project-folder.gen";

async function call<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  if (!isTauri()) throw new Error("Open Arbor Desktop to manage project files.");
  try {
    return await invoke<T>(command, args);
  } catch (error) {
    throw new Error(typeof error === "string" ? error : "Couldn’t access the project folder.", { cause: error });
  }
}

export const projectFolder = {
  get: () => call<string | null>("get_project_folder"),
  choose: () => call<string | null>("choose_project_folder"),
  disconnect: () => call<void>("disconnect_project_folder"),
  open: () => call<void>("open_project_folder"),
  sync: (editingNode: string | null) => call<SyncReport>("sync_project_folder", { editingNode }),
};
