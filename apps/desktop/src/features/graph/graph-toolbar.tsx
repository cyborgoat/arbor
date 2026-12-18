import { BookOpen, CircleDot, Link2, ListTree, Plus, Search, Undo2 } from "lucide-react";
import { Breadcrumbs } from "@/components/ui/breadcrumbs";
import { ActionMenu, ActionMenuItem } from "@/components/ui/action-menu";
import { Button } from "@/components/ui/button";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { StudyGuideActivity } from "@/features/learning/study-guide-activity";
import { projectsCrumb } from "@/features/navigation/crumbs";
import type { Node } from "@/lib/graph.gen";

interface GraphToolbarProps {
  projectId: string;
  nodes: Node[];
  projectTitle: string;
  centerQuestion: string;
  centeredOnTopic: boolean;
  canResetCenter: boolean;
  canLink: boolean;
  onStudyGuide: () => void;
  onShowNodeList: () => void;
  onResetCenter: () => void;
  onAddNode: () => void;
  onAddLink: () => void;
  onGenerateQuestions: () => void;
}

export function GraphToolbar({
  projectId,
  nodes,
  projectTitle,
  centerQuestion,
  centeredOnTopic,
  canResetCenter,
  canLink,
  onStudyGuide,
  onShowNodeList,
  onResetCenter,
  onAddNode,
  onAddLink,
  onGenerateQuestions,
}: GraphToolbarProps) {
  return (
    <header className="z-20 flex h-13 shrink-0 items-center gap-2 border-b border-border/80 bg-card/85 px-3 backdrop-blur-md sm:px-4">
      <SidebarTrigger />
      <div className="min-w-0 flex-1">
        <h1 id="project-title" className="sr-only">{projectTitle}</h1>
        <Breadcrumbs items={[projectsCrumb(), { label: projectTitle }]} />
        {(!centeredOnTopic || centerQuestion !== projectTitle) && (
          <p
            className="mt-0.5 flex items-center gap-1 text-[11px] leading-tight text-muted-foreground"
            title={centerQuestion}
          >
            <CircleDot className="size-3 shrink-0 text-primary/70" aria-hidden="true" />
            <span className="truncate">{centerQuestion}</span>
          </p>
        )}
      </div>

      <div className="flex items-center gap-1.5">
        {!centeredOnTopic && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                size="icon"
                variant="ghost"
                disabled={!canResetCenter}
                onClick={onResetCenter}
                aria-label="Return to project topic"
              >
                <Undo2 className="size-4" aria-hidden="true" />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="bottom">Return to project topic</TooltipContent>
          </Tooltip>
        )}

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              size="compact"
              variant="ghost"
              aria-label="Find nodes"
              onClick={onShowNodeList}
              className="gap-1.5 text-muted-foreground hover:text-foreground"
            >
              <Search className="size-4" aria-hidden="true" />
              <span className="hidden sm:inline">Find</span>
              <kbd className="hidden rounded border border-border/80 bg-muted/80 px-1.5 py-0.5 font-mono text-[10.5px] font-medium text-muted-foreground sm:inline-block">
                ⌘K
              </kbd>
            </Button>
          </TooltipTrigger>
          <TooltipContent side="bottom">Find nodes (⌘K)</TooltipContent>
        </Tooltip>

        <StudyGuideActivity projectId={projectId} nodes={nodes} />
        <Button size="compact" onClick={onStudyGuide}>
          <BookOpen className="size-4" aria-hidden="true" /> Study guide
        </Button>
        <ActionMenu
          label="Add to graph"
          title="Add"
          variant="outline"
          icon={<Plus className="size-3.5" aria-hidden="true" />}
        >
          <ActionMenuItem onSelect={onAddNode}>
            <Plus className="size-4 text-muted-foreground" aria-hidden="true" /> Add node
          </ActionMenuItem>
          <ActionMenuItem onSelect={onAddLink}>
            <Link2 className="size-4 text-muted-foreground" aria-hidden="true" /> {canLink ? "Link nodes" : "Link type"}
          </ActionMenuItem>
          <ActionMenuItem onSelect={onGenerateQuestions}>
            <ListTree className="size-4 text-primary" aria-hidden="true" />{" "}
            {centeredOnTopic ? "Generate questions" : "Expand question"}
          </ActionMenuItem>
        </ActionMenu>
      </div>
    </header>
  );
}
