import { useState, type FormEvent, type ReactNode } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { EdgeType, Node } from "@/lib/graph.gen";
import { useCreateNode } from "./queries";

const selectStyle = "w-full min-w-0 rounded-md border border-input bg-card px-2 py-2 text-sm focus-visible:outline-2 focus-visible:outline-primary";

function EditDialog({ title, onClose, children }: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-md" onOpenAutoFocus={(event) => {
        const target = event.currentTarget;
        const input = target instanceof HTMLElement ? target.querySelector<HTMLElement>("[data-initial-focus]") : null;
        if (input) {
          event.preventDefault();
          input.focus();
        }
      }}>
        <header className="flex items-center justify-between border-b border-border px-4 py-2">
          <DialogTitle className="font-semibold">{title}</DialogTitle>
          <DialogClose asChild>
            <Button variant="ghost" size="icon" title="Close" aria-label="Close">
              <X size={16} aria-hidden="true" />
            </Button>
          </DialogClose>
        </header>
        {children}
      </DialogContent>
    </Dialog>
  );
}

export function AddNodeDialog({ projectId, onClose }: { projectId: string; onClose: () => void }) {
  const [question, setQuestion] = useState("");
  const createNode = useCreateNode(projectId);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!question.trim() || createNode.isPending) return;
    createNode.mutate({ projectId, question: question.trim(), canvasX: null, canvasY: null }, { onSuccess: onClose });
  }

  return (
    <EditDialog title="Add node" onClose={onClose}>
      <form className="space-y-3 p-4" onSubmit={submit}>
        <label className="grid gap-1 text-sm font-medium">
          Question
          <Input data-initial-focus value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="Add a question…" />
        </label>
        {createNode.error && <p role="alert" className="text-sm text-destructive">{createNode.error.message}</p>}
        <div className="flex justify-end">
          <Button size="compact" type="submit" disabled={!question.trim() || createNode.isPending}>Add node</Button>
        </div>
      </form>
    </EditDialog>
  );
}

interface LinkNodesDialogProps {
  nodes: Node[];
  edgeType: EdgeType;
  pending: boolean;
  error: Error | null;
  onEdgeTypeChange: (type: EdgeType) => void;
  onCreateLink: (from: string, to: string) => void;
  onClose: () => void;
}

export function LinkNodesDialog({
  nodes, edgeType, pending, error, onEdgeTypeChange, onCreateLink, onClose,
}: LinkNodesDialogProps) {
  const [sourceId, setSourceId] = useState("");
  const [targetId, setTargetId] = useState("");
  const canLink = sourceId !== targetId && nodes.some(({ id }) => id === sourceId) && nodes.some(({ id }) => id === targetId);
  const options = nodes.map(({ id, question }) => <option key={id} value={id}>{question}</option>);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (canLink && !pending) onCreateLink(sourceId, targetId);
  }

  return (
    <EditDialog title={nodes.length > 1 ? "Link nodes" : "Link type"} onClose={onClose}>
      <form className="space-y-3 p-4" onSubmit={submit}>
        <label className="grid gap-1 text-sm">
          Link type
          <select
            data-initial-focus
            className={selectStyle}
            value={edgeType}
            disabled={pending}
            onChange={(event) => onEdgeTypeChange(event.target.value === "related" ? "related" : "prerequisite")}
          >
            <option value="prerequisite">Prerequisite</option>
            <option value="related">Related</option>
          </select>
          <span className="text-xs text-muted-foreground">Also used when drawing links on the canvas.</span>
        </label>
        {nodes.length > 1 && (
          <>
            <label className="grid gap-1 text-sm">
              {edgeType === "prerequisite" ? "Prerequisite node" : "First node"}
              <select value={sourceId} onChange={(event) => setSourceId(event.target.value)} className={selectStyle} required>
                <option value="">Select a node</option>
                {options}
              </select>
            </label>
            <label className="grid gap-1 text-sm">
              {edgeType === "prerequisite" ? "Dependent node" : "Second node"}
              <select value={targetId} onChange={(event) => setTargetId(event.target.value)} className={selectStyle} required>
                <option value="">Select a node</option>
                {options}
              </select>
            </label>
          </>
        )}
        {error && <p role="alert" className="text-sm text-destructive">{error.message}</p>}
        <div className="flex justify-end">
          {nodes.length > 1 ? (
            <Button size="compact" type="submit" disabled={!canLink || pending}>Add link</Button>
          ) : (
            <DialogClose asChild><Button size="compact">Done</Button></DialogClose>
          )}
        </div>
      </form>
    </EditDialog>
  );
}
