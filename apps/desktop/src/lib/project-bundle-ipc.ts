import { invoke, isTauri } from "@tauri-apps/api/core";
import type { BundleError, BundleImportChoice, BundleImportResult } from "./project-bundles.gen";
import type { Project } from "./projects.gen";

interface BundleCommands {
  export_project_bundle: { args: { id: string }; result: boolean };
  import_project_bundle: { args: undefined; result: BundleImportResult | null };
  resolve_project_bundle_import: {
    args: { token: string; choice: BundleImportChoice };
    result: Project | null;
  };
}

const messages: Record<BundleError, string> = {
  notFound: "This project could not be found.",
  invalidBundle: "This file is damaged or is not an Arbor project bundle.",
  unsupportedVersion: "This project bundle uses a format that this version of Arbor cannot open.",
  tooLarge: "This project bundle exceeds Arbor’s size limits.",
  read: "Arbor couldn’t read the selected bundle.",
  write: "Arbor couldn’t save the bundle. Choose a writable location and a name ending in .arbor.",
  storage: "Arbor couldn’t access your project data. Try again.",
  busy: "Another bundle import is already in progress.",
  importExpired: "This import has expired. Choose the bundle again.",
  projectChanged: "The existing project changed. Choose the bundle again before replacing it.",
};

async function call<Command extends keyof BundleCommands>(
  command: Command,
  args: BundleCommands[Command]["args"],
): Promise<BundleCommands[Command]["result"]> {
  if (!isTauri()) throw new Error("Open the Arbor desktop app to import or export a project.");

  try {
    return await invoke<BundleCommands[Command]["result"]>(command, args);
  } catch (error) {
    const message = typeof error === "string" && Object.hasOwn(messages, error)
      ? messages[error as BundleError]
      : messages.storage;
    throw new Error(message, { cause: error });
  }
}

export const projectBundles = {
  export: (id: string) => call("export_project_bundle", { id }),
  pick: () => call("import_project_bundle", undefined),
  resolve: (token: string, choice: BundleImportChoice) =>
    call("resolve_project_bundle_import", { token, choice }),
};
