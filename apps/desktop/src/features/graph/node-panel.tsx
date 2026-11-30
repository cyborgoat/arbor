import { useEffect, useRef, useState } from "react";
import type { Node } from "@/lib/graph.gen";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { useUpdateNode, useDeleteNode } from "./queries";
import { X, Trash2 } from "lucide-react";

interface NodePanelProps {
  projectId: string;
  node: Node;
  onClose: () => void;
}

export function NodePanel({ projectId, node, onClose }: NodePanelProps) {
  const [localNotes, setLocalNotes] = useState(node.notes ?? "");
  const [isSaving, setIsSaving] = useState(false);
  const updateNode = useUpdateNode(projectId);
  const deleteNode = useDeleteNode(projectId);
  const timeoutRef = useRef<number | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    textareaRef.current?.focus();
  }, []);

  const handleNotesChange = (value: string) => {
    setLocalNotes(value);
    setIsSaving(true);

    if (timeoutRef.current !== null) {
      window.clearTimeout(timeoutRef.current);
    }

    timeoutRef.current = window.setTimeout(() => {
      updateNode.mutate(
        {
          nodeId: node.id,
          question: null,
          notes: value,
        },
        {
          onSettled: () => {
            setIsSaving(false);
          },
        }
      );
    }, 500);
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
    <div className="flex h-full flex-col border-l border-border bg-card">
      <div className="flex items-center justify-between border-b border-border px-4 py-3">
        <h2 className="text-sm font-semibold">Node details</h2>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            onClick={handleDelete}
            aria-label="Delete node"
            className="size-8 px-0"
          >
            <Trash2 size={16} />
          </Button>
          <Button
            variant="outline"
            onClick={onClose}
            aria-label="Close panel"
            className="size-8 px-0"
          >
            <X size={16} />
          </Button>
        </div>
      </div>
      <div className="flex-1 overflow-y-auto p-4">
        <div className="space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-muted-foreground">Question</h3>
            <p className="mt-1 text-lg">{node.question}</p>
          </div>
          <div>
            <div className="flex items-center justify-between">
              <label htmlFor="notes" className="text-sm font-semibold text-muted-foreground">
                Notes
              </label>
              {isSaving && (
                <span className="text-xs text-muted-foreground">Saving…</span>
              )}
            </div>
            <Textarea
              ref={textareaRef}
              id="notes"
              value={localNotes}
              onChange={(e) => handleNotesChange(e.target.value)}
              placeholder="Add your notes here…"
              className="mt-1 min-h-[200px] resize-y"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
