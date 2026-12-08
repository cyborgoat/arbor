import { isTauri } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import type { MutationFilters, QueryClient } from "@tanstack/react-query";
import { answerSaveKey } from "@/features/learning/queries";
import { materialSaveKey } from "@/features/materials/material-queries";
import { noteSaveKey } from "./queries";

export async function protectUnsavedEdits(queryClient: QueryClient) {
  if (!isTauri()) return;

  const cache = queryClient.getMutationCache();
  const filters: MutationFilters = {
    predicate: (mutation) => {
      const field = mutation.options.mutationKey?.[0];
      return field === noteSaveKey[0]
        || field === answerSaveKey[0]
        || field === materialSaveKey[0];
    },
  };
  let closing = false;

  await getCurrentWindow().onCloseRequested(async (event) => {
    if (closing) {
      event.preventDefault();
      return;
    }

    closing = true;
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

    const latestByNode = new Map(cache.findAll(filters).map((mutation) => [
      JSON.stringify(mutation.options.mutationKey), mutation.state.status,
    ]));
    if ([...latestByNode.values()].includes("error") &&
      !window.confirm("Some edits could not be saved. Quit and discard the unsaved edits?")) {
      event.preventDefault();
      closing = false;
    }
  });
}
