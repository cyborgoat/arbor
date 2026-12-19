import { isTauri } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import type { MutationFilters, QueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { getStudyGuidePendingSnapshot } from "@/features/learning/study-guide-pending";
import { answerSaveKey } from "@/features/learning/queries";
import type { materialBuffer } from "@/features/materials/material-buffer";
import { materialSaveKey } from "@/features/materials/material-queries";
import { folderQuery } from "@/features/settings/project-folder-queries";
import { projectFolder } from "@/lib/project-folder-ipc";
import { getQuestionTasks } from "./question-generation";

// A debounced editor draft may not have reached the mutation cache yet.
type Editor = { nodeId: string; materialId: string; buffer: ReturnType<typeof materialBuffer> };
let editor: Editor | undefined;

export function editingNode() {
  return editor?.nodeId ?? null;
}

export async function flushMaterial(nodeId: string, materialId: string) {
  if (!editor || editor.nodeId !== nodeId || editor.materialId !== materialId) return;
  const { buffer } = editor;
  if (!await buffer.flush()) throw new Error("Save your edits before continuing.");
  if (buffer.id !== materialId) throw new Error("The file changed while saving. Please try again.");
}

export function registerEditor(registration: Editor) {
  editor = registration;
  return () => {
    if (editor === registration) editor = undefined;
  };
}

export type CloseChoice = "cancel" | "minimize" | "quit";

export async function protectUnsavedEdits(queryClient: QueryClient, askToClose: () => Promise<CloseChoice>) {
  if (!isTauri()) return;

  const cache = queryClient.getMutationCache();
  const filters: MutationFilters = {
    predicate: (mutation) => {
      const field = mutation.options.mutationKey?.[0];
      return field === answerSaveKey[0] || field === materialSaveKey[0];
    },
  };
  let closing = false;

  const main = getCurrentWindow();
  return main.onCloseRequested(async (event) => {
    if (closing) {
      event.preventDefault();
      return;
    }

    closing = true;
    if (getStudyGuidePendingSnapshot().size || getQuestionTasks().running.some((run) => !run.removed)) {
      const choice = await askToClose();
      if (choice !== "quit") {
        event.preventDefault();
        if (choice === "minimize") {
          await main.minimize().catch(() => toast.error("Couldn’t minimize Arbor. Your tasks are still running."));
        }
        closing = false;
        return;
      }
    }

    const editorSaved = await editor?.buffer.flush();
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
