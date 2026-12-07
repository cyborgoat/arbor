import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { masteryLabel } from "@/features/learning/mastery";
import type { Node } from "@/lib/graph.gen";

interface NodeListDialogProps {
  nodes: Node[];
  rootId: string;
  centerId: string;
  selectedNodeId: string | null;
  onSelectNode: (nodeId: string) => void;
  onClose: () => void;
}

export function NodeListDialog({ nodes, rootId, centerId, selectedNodeId, onSelectNode, onClose }: NodeListDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState("");
  const normalized = search.trim().toLocaleLowerCase();
  const matches = nodes.filter((node) =>
    node.question.toLocaleLowerCase().includes(normalized) ||
    node.notes?.toLocaleLowerCase().includes(normalized),
  );

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    dialog.showModal();
    searchRef.current?.focus();
    return () => dialog.close();
  }, []);

  function dismiss() {
    dialogRef.current?.close();
    onClose();
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="node-list-title"
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        dismiss();
      }}
      onCancel={(event) => {
        event.preventDefault();
        dismiss();
      }}
      className="m-auto w-[calc(100%-2rem)] max-w-xl overflow-hidden rounded-xl border border-border bg-card p-0 text-foreground shadow-lg backdrop:bg-black/40"
    >
      <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-3">
        <h2 id="node-list-title" className="text-lg font-semibold">Find nodes</h2>
        <Button variant="ghost" size="icon" onClick={dismiss} aria-label="Close node list">
          <X size={16} aria-hidden="true" />
        </Button>
      </div>
      <div className="border-b border-border px-5 py-3">
        <Input
          ref={searchRef}
          type="search"
          aria-label="Search nodes and notes"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search questions and notes…"
        />
      </div>
      <div className="max-h-[55dvh] overflow-y-auto p-5">
        {matches.length === 0 ? (
          <p role="status" className="text-sm text-muted-foreground">No matching nodes.</p>
        ) : (
          <ul className="space-y-2">
            {matches.map((node) => (
              <li key={node.id}>
                <button
                  type="button"
                  aria-current={selectedNodeId === node.id ? "true" : undefined}
                  onClick={() => {
                    onSelectNode(node.id);
                    dismiss();
                  }}
                  className="w-full rounded-md border border-border px-3 py-2 text-left hover:bg-accent aria-[current=true]:bg-accent"
                >
                  <span className="block text-xs text-muted-foreground">
                    {node.id === centerId ? "Graph center · " : node.id === rootId ? "Project topic · " : ""}
                    {masteryLabel(node.masteryLevel)}
                  </span>
                  <span className="block font-medium wrap-anywhere">{node.question}</span>
                  {node.notes && <span className="line-clamp-2 text-sm text-muted-foreground wrap-anywhere">{node.notes}</span>}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </dialog>
  );
}
