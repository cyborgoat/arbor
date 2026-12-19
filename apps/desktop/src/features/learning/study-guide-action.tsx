import { useState, useSyncExternalStore } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { BookOpen, BookPlus, LoaderCircle, RotateCw } from "lucide-react";
import { toast } from "sonner";
import { buttonVariants } from "@/components/ui/button";
import { CommandItem } from "@/components/ui/command";
import { invalidateMaterials, projectMaterials } from "@/features/materials/material-queries";
import { RequestConfirmation } from "@/features/settings/request-confirmation";
import type { AttachmentNode } from "@/lib/attachments.gen";
import { studyGuides } from "@/lib/study-guide-ipc";
import { cn } from "@/lib/utils";
import { LearningAction, LearningProgress } from "./learning-action";
import {
  beginStudyGuidePending, endStudyGuidePending, getStudyGuidePendingSnapshot,
  subscribeStudyGuidePending, updateStudyGuidePendingStatus,
} from "./study-guide-pending";

type GuideTarget = AttachmentNode & { question: string };

export function useStudyGuide({ projectId, nodeId, question }: GuideTarget) {
  const [confirming, setConfirming] = useState(false);
  const navigate = useNavigate();
  const client = useQueryClient();
  const list = useQuery(projectMaterials(projectId));
  const guide = list.data?.find((row) => row.nodeId === nodeId && row.file.studyGuide)?.file;
  const pending = useSyncExternalStore(subscribeStudyGuidePending, getStudyGuidePendingSnapshot).get(nodeId);

  async function activate() {
    if (pending || list.isPending) return;
    if (list.isError) {
      await list.refetch();
      return;
    }
    if (guide) {
      await navigate({
        to: "/projects/$projectId/nodes/$nodeId/materials/$materialId",
        params: { projectId, nodeId, materialId: guide.id },
      });
      return;
    }
    setConfirming(true);
  }

  async function generate() {
    setConfirming(false);
    if (guide || pending || !list.isSuccess) return;
    const input = { projectId, nodeId, runId: crypto.randomUUID() };
    if (!beginStudyGuidePending({ ...input, question })) return;
    try {
      const file = await studyGuides.generate(input, (event) => {
        updateStudyGuidePendingStatus(nodeId, input.runId, event);
      });
      await invalidateMaterials(client, nodeId);
      endStudyGuidePending(nodeId, input.runId, { outcome: "ready", fileId: file.id });
      toast.success("Study guide ready", { description: question });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Arbor couldn’t generate this study guide.";
      const cause = error instanceof Error ? error.cause : null;
      const detail = cause && typeof cause === "object" && "code" in cause && cause.code === "provider"
        && "detail" in cause ? cause.detail : null;
      if (detail === "cancelled") {
        endStudyGuidePending(nodeId, input.runId, { outcome: "cancelled" });
      } else {
        endStudyGuidePending(nodeId, input.runId, { outcome: "failed", message, needsSettings: detail === "notConfigured" });
        toast.error(message, { description: question });
      }
    }
  }

  async function cancel() {
    if (!pending) return;
    updateStudyGuidePendingStatus(nodeId, pending.runId, "Cancelling…");
    try {
      await studyGuides.cancel(pending.runId);
    } catch (error) {
      updateStudyGuidePendingStatus(nodeId, pending.runId, pending.status);
      toast.error(error instanceof Error ? error.message : "Couldn’t cancel study guide generation.", { description: question });
    }
  }

  const label = pending?.status ?? (list.isPending ? "Checking…" : list.isError ? "Retry" : guide ? "Open" : "Generate");
  const confirmation = confirming && (
    <RequestConfirmation
      request="generation"
      title="Generate a study guide?"
      subject={question}
      description="Arbor will send this question and any learning goal to your AI provider and save the guide in Materials."
      action="Generate guide"
      onCancel={() => setConfirming(false)}
      onConfirm={generate}
    />
  );
  return { label, pending, loading: list.isPending, error: list.error, guide, activate, cancel, confirmation };
}

export function StudyGuidePreview({ nodeId }: { nodeId: string }) {
  const summary = useSyncExternalStore(subscribeStudyGuidePending, getStudyGuidePendingSnapshot).get(nodeId)?.summary;
  if (!summary) return null;
  return (
    <div role="status" className="space-y-1 rounded-xl bg-muted/60 px-3.5 py-3">
      <p className="text-xs font-semibold text-muted-foreground">Study guide preview</p>
      <p className="text-sm leading-relaxed wrap-anywhere">{summary}</p>
    </div>
  );
}

export function StudyGuideAction({ disabled, ...node }: GuideTarget & { disabled?: boolean }) {
  const { label, pending, loading, error, guide, activate, cancel, confirmation } = useStudyGuide(node);
  if (pending) {
    return (
      <LearningProgress
        status={label}
        cancelLabel="Cancel study guide generation"
        cancelling={label === "Cancelling…"}
        onCancel={cancel}
      />
    );
  }
  return (
    <>
      <LearningAction icon={error ? RotateCw : guide ? BookOpen : BookPlus} disabled={disabled || loading} onClick={activate}>
        {loading ? "Checking study guide…" : error ? "Retry loading guide" : `${label} study guide`}
      </LearningAction>
      {confirmation}
    </>
  );
}

export function StudyGuideItem({ onShowProgress, ...node }: GuideTarget & {
  onShowProgress: () => void;
}) {
  const { question } = node;
  const { label, pending, loading, error, guide, activate, confirmation } = useStudyGuide(node);
  const ready = guide && !pending && !error;
  const Icon = pending || loading ? LoaderCircle : error ? RotateCw : ready ? BookOpen : BookPlus;
  return (
    <>
      <CommandItem
        value={node.nodeId}
        keywords={[question]}
        disabled={loading && !pending}
        onSelect={() => pending ? onShowProgress() : void activate()}
        className="group cursor-pointer gap-5 rounded-lg py-1.5 data-[selected=true]:bg-muted"
      >
        <span className="min-w-0 flex-1 space-y-1">
          <span className="line-clamp-3 leading-5 wrap-anywhere" title={question}>{question}</span>
          {pending?.summary && (
            <span className="line-clamp-2 text-xs leading-5 wrap-anywhere" title={pending.summary}>{pending.summary}</span>
          )}
          {pending && <span role="status" className="block text-xs text-muted-foreground">{label}</span>}
        </span>
        <span className={cn(
          buttonVariants({ variant: "ghost", size: "compact" }),
          "w-26 group-data-[selected=true]:bg-card group-data-[selected=true]:text-foreground",
          ready && "text-foreground",
        )}>
          <Icon className={cn((pending || loading) && "motion-safe:animate-spin")} aria-hidden="true" />
          {pending ? "Progress" : label}
        </span>
      </CommandItem>
      {confirmation}
    </>
  );
}
