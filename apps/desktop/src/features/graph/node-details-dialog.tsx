import { useRef, useState } from "react";
import { useIsMutating } from "@tanstack/react-query";
import { ArrowLeft, CircleDot, CircleHelp, GitFork, MoreHorizontal, Sprout, Trash2, X } from "lucide-react";
import type { Node } from "@/lib/graph.gen";
import { ActionMenu, ActionMenuItem, ActionMenuSeparator } from "@/components/ui/action-menu";
import { IconButton } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { LearningAction, LearningProgress } from "@/features/learning/learning-action";
import { StudyGuideAction, StudyGuidePreview } from "@/features/learning/study-guide-action";
import { NodeLearning } from "@/features/learning/node-learning";
import { nodeAnswerKey } from "@/features/learning/queries";
import { GenerationHint } from "./generation-hint";
import { cancelQuestions, type QuestionAction } from "./question-generation";
import { NodeAttachments, NodeFileList } from "./node-attachments";

export type NodeDetailsSection = "mastery" | "materials";

interface NodeDetailsDialogProps {
  projectId: string;
  node: Node;
  goal?: string | null;
  isRoot: boolean;
  isCenter: boolean;
  canSetCenter: boolean;
  arranging: boolean;
  arrangementError: Error | null;
  section?: NodeDetailsSection;
  deleting: boolean;
  deleteError: Error | null;
  onSetCenter: () => void;
  onDelete: () => void;
  onClose: () => void;
  expansion: QuestionAction;
  onExpand: () => void;
}

export function NodeDetailsDialog({
  projectId, node, goal, isRoot, isCenter, canSetCenter, arranging, arrangementError, section,
  deleting, deleteError, onSetCenter, onDelete, onClose, expansion, onExpand,
}: NodeDetailsDialogProps) {
  const [managingFiles, setManagingFiles] = useState(section === "materials");
  const { running } = expansion;
  const NodeIcon = isRoot ? Sprout : CircleHelp;
  const questionRef = useRef<HTMLHeadingElement>(null);
  const isSavingAnswer = useIsMutating({ mutationKey: nodeAnswerKey(node.id) }) > 0;

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent
        className="rounded-[22px]"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          questionRef.current?.focus({ preventScroll: true });
        }}
      >
        <header className="flex shrink-0 items-center gap-1 pt-3 pr-3 pl-5">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1 text-[13px] font-medium text-muted-foreground">
            <NodeIcon className="size-4" aria-hidden="true" />
            <span>{isRoot ? "Project topic" : "Question"}</span>
            {isCenter && (
              <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-1 text-xs text-foreground">
                <CircleDot className="size-3" aria-hidden="true" /> Graph center
              </span>
            )}
          </div>
          {managingFiles && (
            <IconButton label="Back to question" onClick={() => setManagingFiles(false)}>
              <ArrowLeft aria-hidden="true" />
            </IconButton>
          )}
          {(!isCenter || !isRoot) && (
            <ActionMenu label="Node actions" icon={<MoreHorizontal className="size-4" aria-hidden="true" />}>
              {!isCenter && (
                <ActionMenuItem onSelect={onSetCenter} disabled={!canSetCenter || deleting}>
                  <CircleDot className="size-4 text-muted-foreground" aria-hidden="true" /> Set as graph center
                </ActionMenuItem>
              )}
              {!isCenter && !isRoot && <ActionMenuSeparator />}
              {!isRoot && (
                <ActionMenuItem
                  className="text-destructive data-highlighted:bg-destructive/10 data-highlighted:text-destructive"
                  onSelect={onDelete}
                  disabled={arranging || isSavingAnswer || deleting}
                >
                  <Trash2 className="size-4" aria-hidden="true" /> Delete node
                </ActionMenuItem>
              )}
            </ActionMenu>
          )}
          <DialogClose asChild>
            <IconButton label="Close node details">
              <X aria-hidden="true" />
            </IconButton>
          </DialogClose>
        </header>

        <div key={managingFiles ? "files" : "question"} className="min-h-0 space-y-4 overflow-y-auto overscroll-contain px-5 pt-2 pb-4">
          <div className="space-y-3">
            <DialogTitle
              ref={questionRef}
              tabIndex={-1}
              className="text-xl leading-snug font-semibold tracking-tight text-balance wrap-anywhere outline-none sm:text-[22px]"
            >
              {node.question}
            </DialogTitle>
            {!managingFiles && goal && (
              <div className="space-y-1">
                <p className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">Learning goal</p>
                <p className="text-sm leading-relaxed whitespace-pre-wrap wrap-anywhere text-foreground/80">{goal}</p>
              </div>
            )}
            {arranging && <p role="status" className="text-xs text-muted-foreground">Arranging graph…</p>}
            {arrangementError && <p role="alert" className="text-xs text-destructive">{arrangementError.message}</p>}
            {deleteError && <p role="alert" className="text-xs text-destructive">{deleteError.message}</p>}
          </div>
          <GenerationHint projectId={projectId} nodeId={node.id} expanding={Boolean(running)} />
          <StudyGuidePreview nodeId={node.id} />
          {!managingFiles && (
            <NodeLearning
              nodeId={node.id}
              guideAction={<StudyGuideAction projectId={projectId} nodeId={node.id} question={node.question} disabled={deleting} />}
              expandAction={running ? (
                <LearningProgress
                  status={expansion.label}
                  cancelLabel="Cancel question generation"
                  cancelling={running.cancelling}
                  onCancel={() => void cancelQuestions(running.runId)}
                />
              ) : (
                <LearningAction icon={GitFork} onClick={onExpand} disabled={deleting || expansion.disabled}>
                  {expansion.label}
                </LearningAction>
              )}
            />
          )}
          {managingFiles ? (
            <NodeAttachments projectId={projectId} nodeId={node.id} question={node.question} />
          ) : (
            <NodeFileList projectId={projectId} nodeId={node.id} onManage={() => setManagingFiles(true)} />
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
