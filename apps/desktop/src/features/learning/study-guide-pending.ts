import type { StudyGuideEvent } from "@/lib/study-guides.gen";

export type PendingStudyGuide = {
  projectId: string;
  nodeId: string;
  runId: string;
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

export function beginStudyGuidePending(entry: Omit<PendingStudyGuide, "status"> & { status?: string }) {
  if (pendingByNode.has(entry.nodeId)) return false;
  pendingByNode.set(entry.nodeId, {
    projectId: entry.projectId,
    nodeId: entry.nodeId,
    runId: entry.runId,
    status: entry.status ?? "Preparing…",
  });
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

export function endStudyGuidePending(nodeId: string, runId: string) {
  const current = pendingByNode.get(nodeId);
  if (!current) return;
  if (runId && current.runId !== runId) return;
  pendingByNode.delete(nodeId);
  emit();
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
