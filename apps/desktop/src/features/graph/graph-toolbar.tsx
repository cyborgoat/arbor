import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Plus, List } from "lucide-react";
import { useCreateNode } from "./queries";

interface GraphToolbarProps {
  projectId: string;
  onShowNodeList: () => void;
}

export function GraphToolbar({ projectId, onShowNodeList }: GraphToolbarProps) {
  const [newNodeQuestion, setNewNodeQuestion] = useState("");
  const createNode = useCreateNode(projectId);

  const handleCreateNode = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newNodeQuestion.trim()) return;

    createNode.mutate(
      {
        projectId,
        question: newNodeQuestion.trim(),
        canvasX: null,
        canvasY: null,
      },
      {
        onSuccess: () => {
          setNewNodeQuestion("");
        },
      }
    );
  };

  return (
    <div className="border-b border-border bg-card px-4 py-3">
      <form onSubmit={handleCreateNode} className="flex items-center gap-2">
        <Button
          type="button"
          variant="outline"
          onClick={onShowNodeList}
          aria-label="Show node list"
          className="px-3"
        >
          <List size={16} />
        </Button>
        <Input
          value={newNodeQuestion}
          onChange={(e) => setNewNodeQuestion(e.target.value)}
          placeholder="Add a new node…"
          className="flex-1"
        />
        <Button
          type="submit"
          disabled={!newNodeQuestion.trim() || createNode.isPending}
        >
          <Plus size={16} className="mr-1" aria-hidden="true" />
          Add node
        </Button>
      </form>
    </div>
  );
}
