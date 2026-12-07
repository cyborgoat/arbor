import { useRef, useState } from "react";
import { useIsMutating, useMutationState } from "@tanstack/react-query";
import type { Node } from "@/lib/graph.gen";
import { Textarea } from "@/components/ui/textarea";
import { ActionMenu, ActionMenuItem } from "@/components/ui/action-menu";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { NodeLearning } from "@/features/learning/node-learning";
import { nodeAnswerKey } from "@/features/learning/queries";
import { nodeNoteKey, useSaveNodeNotes } from "./queries";
import { NodeAttachments } from "./node-attachments";
import { CircleDot, MoreHorizontal, X, Sparkles, Trash2 } from "lucide-react";

interface NodeDetailsDialogProps {
  projectId: string;
  node: Node;
  isRoot: boolean;
  isCenter: boolean;
  canSetCenter: boolean;
  arranging: boolean;
  arrangementError: Error | null;
  section?: "attachments";
  deleting: boolean;
  deleteError: Error | null;
  onSetCenter: () => void;
  onDelete: () => void;
  onClose: () => void;
  onExpand: () => void;
}

export function NodeDetailsDialog({
  projectId, node, isRoot, isCenter, canSetCenter, arranging, arrangementError, section,
  deleting, deleteError, onSetCenter, onDelete, onClose, onExpand,
}: NodeDetailsDialogProps) {
  const latestSave = useMutationState({
    filters: { mutationKey: nodeNoteKey(node.id), exact: true },
    select: (mutation) => mutation.state,
  }).at(-1);
  const latestDraft = typeof latestSave?.variables === "string" ? latestSave.variables : null;
  const [localNotes, setLocalNotes] = useState(latestDraft ?? node.notes ?? "");
  const saveNotes = useSaveNodeNotes(node.id);
  const questionRef = useRef<HTMLHeadingElement>(null);
  const attachmentsRef = useRef<HTMLHeadingElement>(null);
  const isSaving = latestSave?.status === "pending";
  const isSavingAnswer = useIsMutating({ mutationKey: nodeAnswerKey(node.id) }) > 0;
  const saveError = latestSave?.status === "error" ? latestSave.error : null;

  const handleNotesChange = (value: string) => {
    setLocalNotes(value);
    saveNotes.mutate(value);
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent
        onOpenAutoFocus={(event) => {
          const heading = section === "attachments" ? attachmentsRef.current : questionRef.current;
          if (!heading) return;
          event.preventDefault();
          heading.focus({ preventScroll: true });
          if (section === "attachments") heading.scrollIntoView({ block: "start" });
        }}
      >
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-border px-5 py-1.5">
          <DialogTitle className="text-sm font-semibold text-muted-foreground">{isRoot ? "Project topic" : "Node details"}</DialogTitle>
          <div className="flex items-center gap-1">
            {(!isCenter || !isRoot) && (
              <ActionMenu label="Node actions" icon={<MoreHorizontal size={17} aria-hidden="true" />} iconOnly>
                {!isCenter && (
                  <ActionMenuItem onSelect={onSetCenter} disabled={!canSetCenter || deleting}>
                    <CircleDot size={15} aria-hidden="true" /> Set as graph center
                  </ActionMenuItem>
                )}
                {!isRoot && (
                  <>
                    <ActionMenuItem onSelect={onExpand} disabled={deleting}>
                      <Sparkles size={15} aria-hidden="true" /> Expand question
                    </ActionMenuItem>
                    <ActionMenuItem
                      className="text-destructive"
                      onSelect={onDelete}
                      disabled={arranging || isSaving || isSavingAnswer || deleting}
                    >
                      <Trash2 size={15} aria-hidden="true" /> Delete node
                    </ActionMenuItem>
                  </>
                )}
              </ActionMenu>
            )}
            <DialogClose asChild>
              <Button variant="ghost" size="icon" aria-label="Close node details" title="Close node details">
                <X size={16} aria-hidden="true" />
              </Button>
            </DialogClose>
          </div>
        </header>
        <div className="min-h-0 space-y-5 overflow-y-auto overscroll-contain px-5 py-4">
          <div>
            {isCenter && (
              <p className="mb-1 flex items-center gap-1 text-xs font-medium text-muted-foreground">
                <CircleDot size={13} aria-hidden="true" /> Graph center
              </p>
            )}
            <h3 ref={questionRef} tabIndex={-1} className="text-xl font-semibold wrap-anywhere">{node.question}</h3>
            {arranging && <p role="status" className="mt-1 text-xs text-muted-foreground">Arranging graph…</p>}
            {arrangementError && <p role="alert" className="mt-1 text-sm text-destructive">{arrangementError.message}</p>}
          </div>
          <NodeLearning nodeId={node.id} />
          <NodeAttachments projectId={projectId} nodeId={node.id} headingRef={attachmentsRef} />
          <div>
            <div className="flex items-center justify-between">
              <label htmlFor="notes" className="text-sm font-semibold text-muted-foreground">
                Notes
              </label>
              <span role="status" className="text-xs text-muted-foreground">
                {isSaving ? "Saving…" : latestSave?.status === "success" ? "Saved" : ""}
              </span>
            </div>
            <Textarea
              id="notes"
              aria-invalid={!!saveError}
              aria-describedby={saveError ? "note-save-error" : undefined}
              value={localNotes}
              onChange={(e) => handleNotesChange(e.target.value)}
              placeholder="Add your notes here…"
              className="mt-1 min-h-28 resize-y"
            />
            {saveError && (
              <div className="mt-2 space-y-2">
                <p id="note-save-error" role="alert" className="text-sm text-destructive">{saveError.message}</p>
                <Button variant="outline" onClick={() => saveNotes.mutate(localNotes)}>Retry save</Button>
              </div>
            )}
          </div>
          {deleteError && <p role="alert" className="text-sm text-destructive">{deleteError.message}</p>}
        </div>
      </DialogContent>
    </Dialog>
  );
}
