import { useState, type FormEvent, type ReactNode } from "react";
import { Link2, SquarePlus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { EdgeType, Node } from "@/lib/graph.gen";
import { useCreateNode } from "./queries";

function EditDialog({ title, onClose, children }: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent
        className="max-w-md"
        onOpenAutoFocus={(event) => {
          const target = event.currentTarget;
          const input = target instanceof HTMLElement ? target.querySelector<HTMLElement>("[data-initial-focus]") : null;
          if (input) {
            event.preventDefault();
            input.focus();
          }
        }}
      >
        <DialogHeader className="flex-row items-center justify-between space-y-0">
          <DialogTitle>{title}</DialogTitle>
          <DialogClose asChild>
            <Button variant="ghost" size="icon-sm" title="Close" aria-label="Close">
              <X className="size-4" aria-hidden="true" />
            </Button>
          </DialogClose>
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  );
}

export function AddNodeDialog({ projectId, nodes, defaultLinkedNodeId, onClose }: {
  projectId: string;
  nodes: Node[];
  defaultLinkedNodeId: string;
  onClose: () => void;
}) {
  const [question, setQuestion] = useState("");
  const [linkedNodeId, setLinkedNodeId] = useState(defaultLinkedNodeId);
  const [edgeType, setEdgeType] = useState<EdgeType>("prerequisite");
  const createNode = useCreateNode(projectId);
  const canAdd = Boolean(question.trim()) && nodes.some(({ id }) => id === linkedNodeId);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!canAdd || createNode.isPending) return;
    createNode.mutate(
      { projectId, question: question.trim(), linkedNodeId, edgeType, canvasX: null, canvasY: null },
      { onSuccess: onClose },
    );
  }

  return (
    <EditDialog title="Add node" onClose={onClose}>
      <form onSubmit={submit}>
        <div className="space-y-3 px-5 py-4">
          <div className="space-y-1.5">
            <Label htmlFor="add-node-question">Question</Label>
            <Input
              id="add-node-question"
              data-initial-focus
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
              placeholder="Add a question…"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="add-node-linked">Connect to</Label>
            <Select value={linkedNodeId} onValueChange={setLinkedNodeId} disabled={createNode.isPending}>
              <SelectTrigger id="add-node-linked">
                <SelectValue placeholder="Select a node" />
              </SelectTrigger>
              <SelectContent>
                {nodes.map(({ id, question: text }) => (
                  <SelectItem key={id} value={id}>{text}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="add-node-type">Relationship</Label>
            <Select
              value={edgeType}
              disabled={createNode.isPending}
              onValueChange={(value) => setEdgeType(value === "related" ? "related" : "prerequisite")}
            >
              <SelectTrigger id="add-node-type">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="prerequisite">Prerequisite of the selected node</SelectItem>
                <SelectItem value="related">Related to the selected node</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {createNode.error && <p role="alert" className="text-xs font-medium text-destructive">{createNode.error.message}</p>}
        </div>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline" size="compact">Cancel</Button>
          </DialogClose>
          <Button size="compact" type="submit" disabled={!canAdd || createNode.isPending}>
            <SquarePlus aria-hidden="true" />
            {createNode.isPending ? "Adding…" : "Add node"}
          </Button>
        </DialogFooter>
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

  function submit(event: FormEvent) {
    event.preventDefault();
    if (canLink && !pending) onCreateLink(sourceId, targetId);
  }

  return (
    <EditDialog title={nodes.length > 1 ? "Link nodes" : "Link type"} onClose={onClose}>
      <form onSubmit={submit}>
        <div className="space-y-4 px-5 py-4">
          <div className="space-y-1.5">
            <Label htmlFor="link-edge-type">Link type</Label>
            <Select
              value={edgeType}
              disabled={pending}
              onValueChange={(value) => onEdgeTypeChange(value === "related" ? "related" : "prerequisite")}
            >
              <SelectTrigger id="link-edge-type" data-initial-focus>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="prerequisite">Prerequisite</SelectItem>
                <SelectItem value="related">Related</SelectItem>
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">Also used when drawing links on the canvas.</p>
          </div>

          {nodes.length > 1 && (
            <>
              <div className="space-y-1.5">
                <Label htmlFor="link-source-node">
                  {edgeType === "prerequisite" ? "Prerequisite node" : "First node"}
                </Label>
                <Select value={sourceId} onValueChange={setSourceId} disabled={pending}>
                  <SelectTrigger id="link-source-node">
                    <SelectValue placeholder="Select a node" />
                  </SelectTrigger>
                  <SelectContent>
                    {nodes.map(({ id, question }) => (
                      <SelectItem key={id} value={id}>{question}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="link-target-node">
                  {edgeType === "prerequisite" ? "Dependent node" : "Second node"}
                </Label>
                <Select value={targetId} onValueChange={setTargetId} disabled={pending}>
                  <SelectTrigger id="link-target-node">
                    <SelectValue placeholder="Select a node" />
                  </SelectTrigger>
                  <SelectContent>
                    {nodes.map(({ id, question }) => (
                      <SelectItem key={id} value={id}>{question}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </>
          )}
          {error && <p role="alert" className="text-xs font-medium text-destructive">{error.message}</p>}
        </div>

        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline" size="compact">{nodes.length > 1 ? "Cancel" : "Done"}</Button>
          </DialogClose>
          {nodes.length > 1 && (
            <Button size="compact" type="submit" disabled={!canLink || pending}>
              <Link2 aria-hidden="true" />
              {pending ? "Linking…" : "Add link"}
            </Button>
          )}
        </DialogFooter>
      </form>
    </EditDialog>
  );
}
