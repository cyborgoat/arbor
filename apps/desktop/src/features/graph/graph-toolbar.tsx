import { BookOpen, CircleDot, Focus, GitFork, Link2, Plus, Search, SquarePlus } from "lucide-react";
import { PageChrome } from "@/components/ui/breadcrumbs";
import { ActionMenu, ActionMenuItem } from "@/components/ui/action-menu";
import { IconButton } from "@/components/ui/button";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { projectsCrumb } from "@/features/navigation/crumbs";
import type { Node } from "@/lib/graph.gen";
import { GenerationActivity } from "./generation-activity";
import type { QuestionAction } from "./question-generation";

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
  centerId: string;
  expansion: QuestionAction;
  onGenerateQuestions: (nodeId: string) => void;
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
  centerId,
  expansion,
  onGenerateQuestions,
}: GraphToolbarProps) {
  return (
    <PageChrome
      leading={<SidebarTrigger />}
      breadcrumbs={[projectsCrumb(), { label: projectTitle }]}
      detail={
        <>
          <h1 id="project-title" className="sr-only">{projectTitle}</h1>
          {(!centeredOnTopic || centerQuestion !== projectTitle) && (
            <p
              className="flex items-center gap-1 text-[11px] leading-tight text-muted-foreground"
              title={centerQuestion}
            >
              <CircleDot className="size-3 shrink-0 text-primary/70" aria-hidden="true" />
              <span className="truncate">{centerQuestion}</span>
            </p>
          )}
        </>
      }
      actions={
        <div role="group" aria-label="Graph actions" className="flex items-center gap-1">
          {!centeredOnTopic && (
            <IconButton label="Return to project topic" disabled={!canResetCenter} onClick={onResetCenter}>
              <Focus aria-hidden="true" />
            </IconButton>
          )}
          <IconButton label="Find nodes" hint="Find nodes (⌘K)" onClick={onShowNodeList}>
            <Search aria-hidden="true" />
          </IconButton>
          <GenerationActivity projectId={projectId} nodes={nodes} onQuestions={onGenerateQuestions} />
          <IconButton label="Study guide" onClick={onStudyGuide}>
            <BookOpen aria-hidden="true" />
          </IconButton>
          <ActionMenu label="Add to graph" icon={<Plus aria-hidden="true" />}>
            <ActionMenuItem onSelect={onAddNode}>
              <SquarePlus className="text-muted-foreground" aria-hidden="true" /> Add node
            </ActionMenuItem>
            <ActionMenuItem onSelect={onAddLink}>
              <Link2 className="text-muted-foreground" aria-hidden="true" /> {canLink ? "Link nodes" : "Link type"}
            </ActionMenuItem>
            <ActionMenuItem disabled={expansion.disabled} onSelect={() => onGenerateQuestions(centerId)}>
              <GitFork className="text-muted-foreground" aria-hidden="true" />{" "}
              {expansion.label}
            </ActionMenuItem>
          </ActionMenu>
        </div>
      }
    />
  );
}
