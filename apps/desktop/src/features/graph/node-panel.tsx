import { useEffect, useRef, useState } from "react";
import { useIsMutating, useMutationState } from "@tanstack/react-query";
import type { Node } from "@/lib/graph.gen";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { NodeLearning } from "@/features/learning/node-learning";
import { nodeAnswerKey } from "@/features/learning/queries";
import { nodeNoteKey, useSaveNodeNotes, useDeleteNode } from "./queries";
import { X, Sparkles, Trash2 } from "lucide-react";

interface NodePanelProps {
  projectId: string;
  node: Node;
  isRoot: boolean;
  onClose: () => void;
  onExpand: () => void;
}

export function NodePanel({ projectId, node, isRoot, onClose, onExpand }: NodePanelProps) {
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

  useEffect(() => {
    questionRef.current?.focus();
  }, []);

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
    <aside id="node-details" aria-label="Node details" className="flex h-full min-w-0 flex-col bg-card">
      <div className="flex items-center justify-between border-b border-border px-4 py-3">
        <h2 className="text-sm font-semibold">Node details</h2>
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
          <Button
            variant="outline"
            onClick={onClose}
            aria-label="Close panel"
            className="size-8 px-0"
          >
            <X size={16} aria-hidden="true" />
          </Button>
        </div>
      </div>
      <div className="flex-1 overflow-y-auto p-4">
        <div className="space-y-4">
          <div>
            <h3 ref={questionRef} tabIndex={-1} className="text-sm font-semibold text-muted-foreground">{isRoot ? "Root question" : "Question"}</h3>
            <p className="mt-1 text-lg wrap-anywhere">{node.question}</p>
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
              className="mt-1 min-h-[200px] resize-y"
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
      </div>
    </aside>
  );
}
