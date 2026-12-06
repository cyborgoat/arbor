import { useRef, useState } from "react";
import { useIsMutating, useMutationState } from "@tanstack/react-query";
import type { Node } from "@/lib/graph.gen";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { NodeLearning } from "@/features/learning/node-learning";
import { nodeAnswerKey } from "@/features/learning/queries";
import { nodeNoteKey, useSaveNodeNotes, useDeleteNode } from "./queries";
import { X, Sparkles, Trash2 } from "lucide-react";

interface NodeDetailsDialogProps {
  projectId: string;
  node: Node;
  isRoot: boolean;
  onClose: () => void;
  onExpand: () => void;
}

export function NodeDetailsDialog({ projectId, node, isRoot, onClose, onExpand }: NodeDetailsDialogProps) {
  const latestSave = useMutationState({
    filters: { mutationKey: nodeNoteKey(node.id), exact: true },
    select: (mutation) => mutation.state,
  }).at(-1);
  const latestDraft = typeof latestSave?.variables === "string" ? latestSave.variables : null;
  const [localNotes, setLocalNotes] = useState(latestDraft ?? node.notes ?? "");
  const saveNotes = useSaveNodeNotes(node.id);
  const deleteNode = useDeleteNode(projectId);
  const questionRef = useRef<HTMLHeadingElement>(null);
  const isSaving = latestSave?.status === "pending";
  const isSavingAnswer = useIsMutating({ mutationKey: nodeAnswerKey(node.id) }) > 0;
  const saveError = latestSave?.status === "error" ? latestSave.error : null;

  const handleNotesChange = (value: string) => {
    setLocalNotes(value);
    saveNotes.mutate(value);
  };

  const handleDelete = () => {
    if (window.confirm("Delete this node and its edges?")) {
      deleteNode.mutate({ nodeId: node.id }, {
        onSuccess: () => {
          onClose();
        },
      });
    }
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent
        onOpenAutoFocus={(event) => {
          if (!questionRef.current) return;
          event.preventDefault();
          questionRef.current.focus({ preventScroll: true });
        }}
      >
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-border px-5 py-3">
          <DialogTitle className="text-sm font-semibold text-muted-foreground">Node details</DialogTitle>
          <div className="flex items-center gap-2">
            {!isRoot && (
              <Button
                variant="outline"
                onClick={handleDelete}
                disabled={isSaving || isSavingAnswer || deleteNode.isPending}
                aria-label="Delete node"
                className="size-8 px-0"
              >
                <Trash2 size={16} aria-hidden="true" />
              </Button>
            )}
            <DialogClose asChild>
              <Button variant="outline" aria-label="Close node details" className="size-8 px-0">
                <X size={16} aria-hidden="true" />
              </Button>
            </DialogClose>
          </div>
        </header>
        <div className="min-h-0 space-y-5 overflow-y-auto overscroll-contain px-5 py-4">
          <div>
            {isRoot && <p className="mb-1 text-sm font-medium text-muted-foreground">Root question</p>}
            <h3 ref={questionRef} tabIndex={-1} className="text-xl font-semibold wrap-anywhere">{node.question}</h3>
            {!isRoot && (
              <Button variant="outline" className="mt-3" onClick={(event) => {
                event.currentTarget.focus();
                onExpand();
              }}>
                <Sparkles size={16} aria-hidden="true" /> Expand question
              </Button>
            )}
          </div>
          <NodeLearning nodeId={node.id} />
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
          {deleteNode.isError && <p role="alert" className="text-sm text-destructive">{deleteNode.error.message}</p>}
        </div>
      </DialogContent>
    </Dialog>
  );
}
