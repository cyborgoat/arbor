import { Button } from "@/components/ui/button";
import type { Node } from "@/lib/graph.gen";
import { X } from "lucide-react";
import { useEffect, useRef } from "react";

interface NodeListDialogProps {
  nodes: Node[];
  selectedNodeId: string | null;
  onSelectNode: (nodeId: string) => void;
  onClose: () => void;
}

export function NodeListDialog({
  nodes,
  selectedNodeId,
  onSelectNode,
  onClose,
}: NodeListDialogProps) {
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  useEffect(() => {
    dialogRef.current?.focus();
  }, []);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        className="max-h-[80vh] w-full max-w-2xl overflow-hidden rounded-lg border border-border bg-card shadow-lg"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="node-list-title"
        tabIndex={-1}
      >
        <div className="flex items-center justify-between border-b border-border px-6 py-4">
          <h2 id="node-list-title" className="text-lg font-semibold">
            All nodes
          </h2>
          <Button
            variant="outline"
            onClick={onClose}
            aria-label="Close dialog"
            className="size-8 px-0"
          >
            <X size={16} />
          </Button>
        </div>
        <div className="max-h-[60vh] overflow-y-auto p-6">
          {nodes.length === 0 ? (
            <p className="text-center text-muted-foreground">No nodes yet</p>
          ) : (
            <ul className="space-y-2" role="list">
              {nodes.map((node) => (
                <li key={node.id}>
                  <button
                    type="button"
                    onClick={() => {
                      onSelectNode(node.id);
                      onClose();
                    }}
                    className={`w-full rounded-md border border-border p-4 text-left transition-colors hover:bg-accent ${
                      selectedNodeId === node.id ? "bg-accent" : ""
                    }`}
                  >
                    <p className="font-medium">{node.question}</p>
                    {node.notes && (
                      <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">
                        {node.notes}
                      </p>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
