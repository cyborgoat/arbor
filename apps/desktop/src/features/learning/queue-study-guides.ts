import type { QueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  beginStudyGuidePending,
  endStudyGuidePending,
  studyGuideEventLabel,
  updateStudyGuidePendingStatus,
} from "@/features/learning/study-guide-pending";
import { studyGuides } from "@/lib/study-guide-ipc";

/** Fire-and-forget study guide generation for newly created nodes. Failures are non-blocking. */
export function queueStudyGuides(client: QueryClient, projectId: string, nodeIds: string[]) {
  if (nodeIds.length === 0) return;
  void (async () => {
    let failed = 0;
    for (const nodeId of nodeIds) {
      const runId = crypto.randomUUID();
      beginStudyGuidePending({ projectId, nodeId, runId });
      try {
        await studyGuides.generate({ projectId, nodeId, runId }, (event) => {
          updateStudyGuidePendingStatus(nodeId, runId, studyGuideEventLabel(event));
        });
        void client.invalidateQueries({ queryKey: ["node-attachments", nodeId] });
      } catch {
        failed += 1;
      } finally {
        endStudyGuidePending(nodeId, runId);
      }
    }
    const created = nodeIds.length - failed;
    if (created > 0) {
      toast.success(
        created === 1
          ? "Study guide ready."
          : `${created} study guides ready.`,
      );
    }
    if (failed > 0) {
      toast.error(
        failed === 1
          ? "Couldn’t generate one study guide."
          : `Couldn’t generate ${failed} study guides.`,
      );
    }
  })();
}
