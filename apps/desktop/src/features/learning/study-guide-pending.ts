export type PendingStudyGuide = {
  projectId: string;
  nodeId: string;
  runId: string;
};

const pendingByNode = new Map<string, PendingStudyGuide>();
const listeners = new Set<() => void>();
let snapshot: ReadonlyMap<string, PendingStudyGuide> = new Map();

function emit() {
  snapshot = new Map(pendingByNode);
  for (const listener of listeners) listener();
}

export function beginStudyGuidePending(entry: PendingStudyGuide) {
  pendingByNode.set(entry.nodeId, entry);
  emit();
}

export function endStudyGuidePending(nodeId: string, runId?: string) {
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
