import { useSyncExternalStore } from "react";
import { getStudyGuidePendingSnapshot, subscribeStudyGuidePending } from "@/features/learning/study-guide-pending";

export function GenerationHint({ projectId, nodeId, expanding }: {
  projectId: string;
  nodeId?: string;
  expanding?: boolean;
}) {
  const guides = useSyncExternalStore(subscribeStudyGuidePending, getStudyGuidePendingSnapshot);
  const generating = nodeId ? guides.has(nodeId) : [...guides.values()].some((run) => run.projectId === projectId);
  if (!generating && !expanding) return null;
  return (
    <p role="status" className="rounded-lg bg-muted/70 px-3 py-2 text-xs leading-5 text-muted-foreground">
      You can close this dialog and keep working. Track progress in Activity. Arbor will notify you when generation finishes.
    </p>
  );
}
