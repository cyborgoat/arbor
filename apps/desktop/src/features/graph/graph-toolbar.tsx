import { useState, type FormEvent } from "react";
import { List, PanelLeft, Plus, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { EdgeType, Node } from "@/lib/graph.gen";
import { useCreateNode } from "./queries";

interface GraphToolbarProps {
  projectId: string;
  nodes: Node[];
  projectsOpen: boolean;
  onToggleProjects: () => void;
  onShowNodeList: () => void;
  onGenerateQuestions: () => void;
  edgeType: EdgeType;
  onEdgeTypeChange: (type: EdgeType) => void;
  onCreateEdge: (from: string, to: string) => void;
  linkPending: boolean;
}

const selectStyle = "min-w-0 rounded-md border border-input bg-card px-2 py-2 text-sm focus-visible:outline-2 focus-visible:outline-primary";

export function GraphToolbar({
  projectId, nodes, projectsOpen, onToggleProjects, onShowNodeList, onGenerateQuestions,
  edgeType, onEdgeTypeChange, onCreateEdge, linkPending,
}: GraphToolbarProps) {
  const [question, setQuestion] = useState("");
  const [linkFormOpen, setLinkFormOpen] = useState(false);
  const [sourceId, setSourceId] = useState("");
  const [targetId, setTargetId] = useState("");
  const createNode = useCreateNode(projectId);

  function handleCreateNode(event: FormEvent) {
    event.preventDefault();
    const submitted = question.trim();
    if (!submitted) return;

    createNode.mutate({ projectId, question: submitted, canvasX: null, canvasY: null }, {
      onSuccess: () => setQuestion((current) => current.trim() === submitted ? "" : current),
    });
  }

  function handleCreateLink(event: FormEvent) {
    event.preventDefault();
    onCreateEdge(sourceId, targetId);
  }

  const canLink = sourceId !== targetId &&
    nodes.some((node) => node.id === sourceId) && nodes.some((node) => node.id === targetId);

  return (
    <div className="z-20 shrink-0 space-y-2 border-b border-border bg-card px-4 py-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="outline"
          onClick={onToggleProjects}
          aria-label="Projects sidebar"
          aria-expanded={projectsOpen}
          aria-controls="project-sidebar"
          className="px-3"
        >
          <PanelLeft size={16} aria-hidden="true" />
        </Button>
        <Button variant="outline" onClick={(event) => {
          event.currentTarget.focus();
          onShowNodeList();
        }} className="px-3">
          <List size={16} aria-hidden="true" /> Find nodes
        </Button>
        <Button variant="outline" onClick={(event) => {
          event.currentTarget.focus();
          onGenerateQuestions();
        }} className="px-3">
          <Sparkles size={16} aria-hidden="true" /> Generate questions
        </Button>
        <form onSubmit={handleCreateNode} className="flex min-w-56 flex-1 items-center gap-2">
          <Input
            aria-label="New node question"
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            placeholder="Add a question…"
            className="min-w-0 flex-1"
          />
          <Button type="submit" disabled={!question.trim() || createNode.isPending}>
            <Plus size={16} aria-hidden="true" /> Add node
          </Button>
        </form>
        <label className="flex items-center gap-2 text-sm">
          Link type
          <select
            className={selectStyle}
            value={edgeType}
            disabled={linkPending}
            onChange={(event) => onEdgeTypeChange(event.target.value === "related" ? "related" : "prerequisite")}
          >
            <option value="prerequisite">Prerequisite</option>
            <option value="related">Related</option>
          </select>
        </label>
        <Button
          variant="outline"
          onClick={() => setLinkFormOpen((open) => !open)}
          aria-expanded={linkFormOpen}
          aria-controls="add-link-form"
          disabled={nodes.length < 2}
        >
          Link nodes
        </Button>
      </div>
      {createNode.isError && <p role="alert" className="text-sm text-destructive">{createNode.error.message}</p>}
      {linkFormOpen && (
        <form id="add-link-form" onSubmit={handleCreateLink} className="flex flex-wrap items-end gap-2 border-t border-border pt-2">
          <label className="grid min-w-36 flex-1 gap-1 text-sm">
            {edgeType === "prerequisite" ? "Prerequisite node" : "First node"}
            <select value={sourceId} onChange={(event) => setSourceId(event.target.value)} className={selectStyle} required>
              <option value="">Select a node</option>
              {nodes.map((node) => <option key={node.id} value={node.id}>{node.question}</option>)}
            </select>
          </label>
          <label className="grid min-w-36 flex-1 gap-1 text-sm">
            {edgeType === "prerequisite" ? "Dependent node" : "Second node"}
            <select value={targetId} onChange={(event) => setTargetId(event.target.value)} className={selectStyle} required>
              <option value="">Select a node</option>
              {nodes.map((node) => <option key={node.id} value={node.id}>{node.question}</option>)}
            </select>
          </label>
          <Button type="submit" disabled={!canLink || linkPending}>Add link</Button>
        </form>
      )}
    </div>
  );
}
