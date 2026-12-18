import type { StudyGuideEvent } from "@/lib/study-guides.gen";

type StudyGuideRun = {
  projectId: string;
  nodeId: string;
  runId: string;
  question: string;
};

export type PendingStudyGuide = StudyGuideRun & {
  status: string;
  summary?: string;
};

export type GuideOutcome =
  | { outcome: "ready"; fileId: string }
  | { outcome: "failed"; message: string }
  | { outcome: "cancelled" };

export type FinishedStudyGuide = StudyGuideRun & GuideOutcome;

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
const historyByProject = new Map<string, readonly FinishedStudyGuide[]>();
const emptyHistory: readonly FinishedStudyGuide[] = [];
const listeners = new Set<() => void>();
let snapshot: ReadonlyMap<string, PendingStudyGuide> = new Map();

function emit() {
  snapshot = new Map(pendingByNode);
  for (const listener of listeners) listener();
}

export function beginStudyGuidePending(entry: StudyGuideRun) {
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
  const finished = { projectId, nodeId, runId, question, ...result };
  historyByProject.set(projectId, [finished, ...getStudyGuideHistory(projectId)].slice(0, 20));
  pendingByNode.delete(nodeId);
  emit();
}

export function getStudyGuideHistory(projectId: string) {
  return historyByProject.get(projectId) ?? emptyHistory;
}

export function clearStudyGuideHistory(projectId: string) {
  if (historyByProject.delete(projectId)) emit();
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
