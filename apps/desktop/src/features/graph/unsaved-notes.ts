import { isTauri } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import type { QueryClient } from "@tanstack/react-query";
import { noteSaveKey } from "./queries";

export async function protectUnsavedNotes(queryClient: QueryClient) {
  if (!isTauri()) return;

  const cache = queryClient.getMutationCache();
  const filters = { mutationKey: noteSaveKey };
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
      mutation.options.mutationKey?.[1], mutation.state.status,
    ]));
    if ([...latestByNode.values()].includes("error") &&
      !window.confirm("Some notes could not be saved. Quit and discard the unsaved edits?")) {
      event.preventDefault();
      closing = false;
    }
  });
}
