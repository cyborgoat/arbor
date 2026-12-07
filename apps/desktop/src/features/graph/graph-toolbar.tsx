import { Link } from "@tanstack/react-router";
import { CircleDot, Link2, PanelLeft, Plus, Search, Sparkles, Undo2 } from "lucide-react";
import { ActionMenu, ActionMenuItem } from "@/components/ui/action-menu";
import { Button } from "@/components/ui/button";

interface GraphToolbarProps {
  projectTitle: string;
  centerQuestion: string;
  centeredOnTopic: boolean;
  projectsOpen: boolean;
  canResetCenter: boolean;
  canLink: boolean;
  onToggleProjects: () => void;
  onShowNodeList: () => void;
  onResetCenter: () => void;
  onAddNode: () => void;
  onAddLink: () => void;
  onGenerateQuestions: () => void;
}

export function GraphToolbar({
  projectTitle, centerQuestion, centeredOnTopic, projectsOpen, canResetCenter, canLink,
  onToggleProjects, onShowNodeList, onResetCenter, onAddNode, onAddLink, onGenerateQuestions,
}: GraphToolbarProps) {
  return (
    <header className="z-20 flex shrink-0 items-center gap-1.5 border-b border-border bg-card px-2 py-1.5 sm:gap-3 sm:px-3">
      <Button
        id="project-sidebar-toggle"
        variant="ghost"
        size="icon"
        onClick={onToggleProjects}
        aria-label="Projects sidebar"
        title="Projects sidebar"
        aria-expanded={projectsOpen}
        aria-controls="project-sidebar"
      >
        <PanelLeft size={17} aria-hidden="true" />
      </Button>
      <div className="min-w-0 flex-1">
        <h1 id="project-title" className="truncate font-display text-xl leading-none text-primary" title={projectTitle}>{projectTitle}</h1>
        {(!centeredOnTopic || centerQuestion !== projectTitle) && (
          <p className="mt-0.5 flex items-center gap-1 text-xs leading-tight text-muted-foreground" title={centerQuestion}>
            <CircleDot size={11} className="shrink-0" aria-hidden="true" />
            <span className="truncate">{centerQuestion}</span>
          </p>
        )}
      </div>
      {!centeredOnTopic && (
        <Button
          size="icon"
          variant="ghost"
          disabled={!canResetCenter}
          onClick={onResetCenter}
          title="Return to project topic"
          aria-label="Return to project topic"
        >
          <Undo2 size={17} aria-hidden="true" />
        </Button>
      )}
      <Button
        size="icon"
        variant="ghost"
        title="Find nodes"
        aria-label="Find nodes"
        onClick={onShowNodeList}
      >
        <Search size={17} aria-hidden="true" />
      </Button>
      <ActionMenu label="Add to graph" title="Add" icon={<Plus size={16} aria-hidden="true" />}>
        <ActionMenuItem onSelect={onAddNode}><Plus size={15} aria-hidden="true" /> Add node</ActionMenuItem>
        <ActionMenuItem onSelect={onAddLink}>
          <Link2 size={15} aria-hidden="true" /> {canLink ? "Link nodes" : "Link type"}
        </ActionMenuItem>
        <ActionMenuItem onSelect={onGenerateQuestions}>
          <Sparkles size={15} aria-hidden="true" /> {centeredOnTopic ? "Generate questions" : "Expand question"}
        </ActionMenuItem>
      </ActionMenu>
    </header>
  );
}

export function WorkspaceNavigation() {
  return (
    <nav aria-label="Arbor" className="flex items-center gap-3 text-sm text-muted-foreground">
      <Link to="/" className="rounded px-1 py-1 hover:text-primary">All projects</Link>
      <Link to="/settings" className="rounded px-1 py-1 hover:text-primary">Settings</Link>
    </nav>
  );
}
