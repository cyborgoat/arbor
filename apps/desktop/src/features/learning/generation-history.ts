import { useSyncExternalStore } from "react";

export type GenerationRun = {
  projectId: string;
  nodeId: string;
  runId: string;
  question: string;
};

type GenerationFailure =
  | { outcome: "failed"; message: string; needsSettings?: boolean }
  | { outcome: "cancelled" };

export type GuideOutcome = { outcome: "ready"; fileId: string } | GenerationFailure;
export type QuestionOutcome = { outcome: "added"; count: number } | { outcome: "discarded" } | GenerationFailure;

export type FinishedGeneration = GenerationRun & (
  | ({ kind: "guide" } & GuideOutcome)
  | ({ kind: "questions" } & QuestionOutcome)
);

const history = new Map<string, readonly FinishedGeneration[]>();
const empty: readonly FinishedGeneration[] = [];
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getGenerationHistory(projectId: string) {
  return history.get(projectId) ?? empty;
}

export function useGenerationHistory(projectId: string) {
  return useSyncExternalStore(subscribe, () => getGenerationHistory(projectId));
}

export function recordGeneration(run: FinishedGeneration) {
  history.set(run.projectId, [run, ...getGenerationHistory(run.projectId)].slice(0, 20));
  for (const listener of listeners) listener();
}

export function clearGenerationHistory(projectId: string) {
  if (history.delete(projectId)) {
    for (const listener of listeners) listener();
  }
}
