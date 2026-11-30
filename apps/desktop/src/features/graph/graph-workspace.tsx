import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { projectDetails } from "@/features/projects/queries";
import type { EdgeType, Node as ProjectNode } from "@/lib/graph.gen";
import { graphQuery, useCreateEdge } from "./queries";
import { GraphCanvas } from "./graph-canvas";
import { GraphToolbar } from "./graph-toolbar";
import { NodePanel } from "./node-panel";
import { NodeListDialog } from "./node-list-dialog";
import { PanelResizeHandle } from "./panel-resize-handle";
import { ProjectSidebar } from "./project-sidebar";
import { ProposalDialog } from "./proposal-dialog";

export function GraphWorkspace({ projectId }: { projectId: string }) {
  const graph = useQuery(graphQuery(projectId));
  const project = useQuery(projectDetails(projectId));
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [showNodeList, setShowNodeList] = useState(false);
  const [projectsOpen, setProjectsOpen] = useState(false);
  const [panelWidth, setPanelWidth] = useState(360);
  const [edgeType, setEdgeType] = useState<EdgeType>("prerequisite");
  const [proposalTarget, setProposalTarget] = useState<ProjectNode | null>(null);
  const [addedPrerequisites, setAddedPrerequisites] = useState<number | null>(null);
  const createEdge = useCreateEdge(projectId);

  if (!graph.data || !project.data) {
    const error = graph.error ?? project.error;
    return (
      <main className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 p-4">
        {error ? (
          <>
            <p role="alert" className="text-destructive">{error.message}</p>
            <Button
              variant="outline"
              disabled={graph.isFetching || project.isFetching}
              onClick={() => {
                void graph.refetch();
                void project.refetch();
              }}
            >
              Try again
            </Button>
          </>
        ) : <p role="status" className="text-muted-foreground">Opening project…</p>}
      </main>
    );
  }

  const selectedNode = graph.data.nodes.find((node) => node.id === selectedNodeId);
  const rootId = project.data.root.id;
  const root = graph.data.nodes.find((node) => node.id === rootId);

  function openProposal(node: ProjectNode) {
    setAddedPrerequisites(null);
    setProposalTarget(node);
  }

  function addLink(fromNodeId: string, toNodeId: string) {
    if (!createEdge.isPending) createEdge.mutate({ projectId, fromNodeId, toNodeId, edgeType });
  }

  return (
    <main className="flex min-h-0 flex-1 flex-col" aria-labelledby="project-title">
      <h1 id="project-title" className="truncate border-b border-border bg-card px-4 pt-2 pb-1 font-display text-2xl text-primary">
        {project.data.title}
      </h1>
      <GraphToolbar
        projectId={projectId}
        nodes={graph.data.nodes}
        projectsOpen={projectsOpen}
        onToggleProjects={() => setProjectsOpen((open) => !open)}
        onShowNodeList={() => setShowNodeList(true)}
        onGenerateQuestions={() => { if (root) openProposal(root); }}
        edgeType={edgeType}
        onEdgeTypeChange={(type) => {
          setEdgeType(type);
          createEdge.reset();
        }}
        onCreateEdge={addLink}
        linkPending={createEdge.isPending}
      />
      {(createEdge.error ?? graph.error) && (
        <p role="alert" className="border-b border-border bg-card px-4 py-2 text-sm text-destructive">
          {(createEdge.error ?? graph.error)?.message}
        </p>
      )}
      {addedPrerequisites !== null && (
        <p role="status" className="border-b border-border bg-card px-4 py-2 text-sm text-muted-foreground">
          Added {addedPrerequisites} {addedPrerequisites === 1 ? "prerequisite" : "prerequisites"}.
        </p>
      )}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        <ProjectSidebar project={project.data} open={projectsOpen} />
        <div className="min-w-0 flex-1">
          <GraphCanvas
            projectId={projectId}
            rootId={rootId}
            graph={graph.data}
            selectedNodeId={selectedNodeId}
            onNodeSelect={setSelectedNodeId}
            onCreateEdge={addLink}
          />
        </div>
        {selectedNode && (
          <>
            <PanelResizeHandle width={panelWidth} onResize={setPanelWidth} />
            <div className="min-w-0 max-w-[68%] shrink-0" style={{ width: panelWidth }}>
              <NodePanel
                key={selectedNode.id}
                projectId={projectId}
                node={selectedNode}
                isRoot={selectedNode.id === rootId}
                onClose={() => setSelectedNodeId(null)}
                onExpand={() => openProposal(selectedNode)}
              />
            </div>
          </>
        )}
      </div>
      {showNodeList && (
        <NodeListDialog
          nodes={graph.data.nodes}
          rootId={rootId}
          selectedNodeId={selectedNodeId}
          onSelectNode={setSelectedNodeId}
          onClose={() => setShowNodeList(false)}
        />
      )}
      {proposalTarget && (
        <ProposalDialog
          projectId={projectId}
          target={graph.data.nodes.find((node) => node.id === proposalTarget.id) ?? proposalTarget}
          hasGoal={Boolean(project.data.goal)}
          isRoot={proposalTarget.id === rootId}
          nodes={graph.data.nodes}
          onClose={() => setProposalTarget(null)}
          onAccepted={(count) => {
            setAddedPrerequisites(count);
            setProposalTarget(null);
          }}
        />
      )}
    </main>
  );
}
