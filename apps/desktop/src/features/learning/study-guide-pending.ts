import type { StudyGuideEvent } from "@/lib/study-guides.gen";
import { recordGeneration, type GenerationRun, type GuideOutcome } from "./generation-history";

export type PendingStudyGuide = GenerationRun & {
  status: string;
  summary?: string;
};

export function studyGuideEventLabel(event: StudyGuideEvent): string {
  switch (event.type) {
    case "preparing":
      return "Preparing…";
    case "searchingWeb":
      return "Searching the web…";
    case "webResultsFound":
      return event.count === 1 ? "1 result found" : `${event.count} results found`;
    case "generating":
      return "Generating study guide…";
    case "receiving":
      return "Reading summary…";
    case "preview":
      return "Writing guide…";
    case "writingFile":
      return "Writing file…";
  }
}

const pendingByNode = new Map<string, PendingStudyGuide>();
const listeners = new Set<() => void>();
let snapshot: ReadonlyMap<string, PendingStudyGuide> = new Map();

function emit() {
  snapshot = new Map(pendingByNode);
  for (const listener of listeners) listener();
}

export function beginStudyGuidePending(entry: GenerationRun) {
  if (pendingByNode.has(entry.nodeId)) return false;
  pendingByNode.set(entry.nodeId, { ...entry, status: "Preparing…" });
  emit();
  return true;
}

export function updateStudyGuidePendingStatus(nodeId: string, runId: string, update: StudyGuideEvent | string) {
  const current = pendingByNode.get(nodeId);
  if (!current || current.runId !== runId) return;
  if (typeof update === "string") {
    pendingByNode.set(nodeId, { ...current, status: update });
  } else {
    if (current.status === "Cancelling…") return;
    const summary = update.type === "preview" ? update.summary
      : update.type === "generating" ? undefined : current.summary;
    pendingByNode.set(nodeId, { ...current, status: studyGuideEventLabel(update), summary });
  }
  emit();
}

export function endStudyGuidePending(nodeId: string, runId: string, result: GuideOutcome) {
  const current = pendingByNode.get(nodeId);
  if (!current || current.runId !== runId) return;
  const { projectId, question } = current;
  pendingByNode.delete(nodeId);
  emit();
  recordGeneration({ kind: "guide", projectId, nodeId, runId, question, ...result });
}

export function getStudyGuidePending(nodeId: string): PendingStudyGuide | undefined {
  return snapshot.get(nodeId);
}

export function subscribeStudyGuidePending(onStoreChange: () => void) {
  listeners.add(onStoreChange);
  return () => {
    listeners.delete(onStoreChange);
  };
}

/** Immutable snapshot for useSyncExternalStore. */
export function getStudyGuidePendingSnapshot() {
  return snapshot;
}
