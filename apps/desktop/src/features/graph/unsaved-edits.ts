import { isTauri } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import type { MutationFilters, QueryClient } from "@tanstack/react-query";
import { answerSaveKey } from "@/features/learning/queries";
import { materialSaveKey } from "@/features/materials/material-queries";
import { folderQuery } from "@/features/settings/project-folder-queries";
import { projectFolder } from "@/lib/project-folder-ipc";

// A debounced editor draft may not have reached the mutation cache yet.
let editor: { flush: () => Promise<boolean>; nodeId: string | null } | undefined;

export function editingNode() {
  return editor?.nodeId ?? null;
}

export function registerEditorFlush(flush: () => Promise<boolean>, nodeId: string | null) {
  const registration = { flush, nodeId };
  editor = registration;
  return () => {
    if (editor === registration) editor = undefined;
  };
}

export async function protectUnsavedEdits(queryClient: QueryClient) {
  if (!isTauri()) return;

  const cache = queryClient.getMutationCache();
  const filters: MutationFilters = {
    predicate: (mutation) => {
      const field = mutation.options.mutationKey?.[0];
      return field === answerSaveKey[0] || field === materialSaveKey[0];
    },
  };
  let closing = false;

  await getCurrentWindow().onCloseRequested(async (event) => {
    if (closing) {
      event.preventDefault();
      return;
    }

    closing = true;
    const editorSaved = await editor?.flush();
    if (queryClient.isMutating(filters)) {
      await new Promise<void>((resolve) => {
        const unsubscribe = cache.subscribe(() => {
          if (queryClient.isMutating(filters) === 0) {
            unsubscribe();
            resolve();
          }
        });
      });
    }

    if (queryClient.getQueryData(folderQuery.queryKey)) {
      // Local saves are authoritative even if a removable drive is unavailable.
      await projectFolder.sync(editingNode()).catch(() => undefined);
    }

    const latestByNode = new Map(cache.findAll(filters).map((mutation) => [
      JSON.stringify(mutation.options.mutationKey), mutation.state.status,
    ]));
    if ((editorSaved === false || [...latestByNode.values()].includes("error")) &&
      !window.confirm("Some edits could not be saved. Quit and discard the unsaved edits?")) {
      event.preventDefault();
      closing = false;
    }
  });
}
