import { useState } from "react";
import { useIsMutating, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { nodeAnswerKey } from "@/features/learning/queries";
import { ProjectNavigation, ProjectSidebar } from "@/features/projects/project-sidebar";
import { projectDetails } from "@/features/projects/queries";
import type { EdgeType, Node as ProjectNode, ProjectGraph } from "@/lib/graph.gen";
import { graphPositionKey, graphQuery, nodeNoteKey, useCreateEdge, useDeleteNode, useSaveGraphLayout } from "./queries";
import { GraphCanvas } from "./graph-canvas";
import { AddNodeDialog, LinkNodesDialog } from "./graph-edit-dialog";
import { GraphToolbar } from "./graph-toolbar";
import { NodeDetailsDialog } from "./node-details-dialog";
import { nodeContextActions } from "./node-context-actions";
import { NodeListDialog } from "./node-list-dialog";
import { ProposalDialog } from "./proposal-dialog";

export function GraphWorkspace({ projectId }: { projectId: string }) {
  const graph = useQuery(graphQuery(projectId));
  const project = useQuery(projectDetails(projectId));
  const client = useQueryClient();
  const [selection, setSelection] = useState<{ nodeId: string; section?: "attachments" } | null>(null);
  const [showNodeList, setShowNodeList] = useState(false);
  const [projectsOpen, setProjectsOpen] = useState(false);
  const [editor, setEditor] = useState<"add" | "link" | null>(null);
  const [edgeType, setEdgeType] = useState<EdgeType>("prerequisite");
  const [proposalTarget, setProposalTarget] = useState<ProjectNode | null>(null);
  const [addedPrerequisites, setAddedPrerequisites] = useState<number | null>(null);
  const createEdge = useCreateEdge(projectId);
  const deleteNode = useDeleteNode(projectId, nodeDeleted);
  const arrangement = useSaveGraphLayout(projectId);
  const [fitRequest, setFitRequest] = useState<{ centerNodeId: string; positions: ProjectGraph["positions"] } | null>(null);
  const savingPosition = useIsMutating({ mutationKey: graphPositionKey(projectId) }) > 0;

  if (!graph.data || !project.data) {
    const error = graph.error ?? project.error;
    return (
      <main className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 p-4">
        <ProjectNavigation />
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

  const currentGraph = graph.data;
  const selectedNodeId = selection?.nodeId ?? null;
  const selectedNode = currentGraph.nodes.find((node) => node.id === selectedNodeId);
  const rootId = project.data.root.id;
  const centerId = currentGraph.centerNodeId;
  const center = currentGraph.nodes.find((node) => node.id === centerId);
  const canStartLayout = !savingPosition && !arrangement.isPending;
  const canArrange = canStartLayout && !deleteNode.isPending;
  const error = graph.error
    ?? (editor !== "link" ? createEdge.error : null)
    ?? (!selectedNode ? arrangement.error : null)
    ?? (deleteNode.variables?.nodeId !== selectedNodeId ? deleteNode.error : null);

  function closeProjects() {
    setProjectsOpen(false);
    document.getElementById("project-sidebar-toggle")?.focus();
  }

  function openProposal(node: ProjectNode) {
    setAddedPrerequisites(null);
    setProposalTarget(node);
  }

  function openDetails(nodeId: string | null, section?: "attachments") {
    if (!arrangement.isPending) arrangement.reset();
    setSelection(nodeId ? { nodeId, section } : null);
  }

  function addLink(fromNodeId: string, toNodeId: string, onSuccess?: () => void) {
    if (!createEdge.isPending) createEdge.mutate({ projectId, fromNodeId, toNodeId, edgeType }, { onSuccess });
  }

  function arrange(centerNodeId: string, source = currentGraph) {
    if (!canStartLayout) return;
    arrangement.mutate({ graph: source, centerNodeId }, {
      onSuccess: (layout) => {
        setFitRequest(layout);
        setSelection((current) => current?.nodeId === centerNodeId ? null : current);
      },
    });
  }

  function canDeleteQuestion(nodeId: string) {
    return nodeId !== rootId && !arrangement.isPending && !deleteNode.isPending
      && client.isMutating({ mutationKey: nodeNoteKey(nodeId) }) === 0
      && client.isMutating({ mutationKey: nodeAnswerKey(nodeId) }) === 0;
  }

  function deleteQuestion(nodeId: string) {
    if (canDeleteQuestion(nodeId) && window.confirm("Delete this node and its edges?")) {
      deleteNode.mutate({ nodeId });
    }
  }

  function nodeDeleted(nodeId: string) {
    setSelection((current) => current?.nodeId === nodeId ? null : current);
    if (nodeId !== centerId) return;
    const updatedGraph = client.getQueryData(graphQuery(projectId).queryKey);
    if (updatedGraph?.centerNodeId === rootId) arrange(rootId, updatedGraph);
  }

  return (
    <main
      className="flex min-h-0 flex-1 flex-col"
      aria-labelledby="project-title"
      onKeyDown={(event) => {
        if (event.key === "Escape" && !event.defaultPrevented && projectsOpen && !selectedNode && !showNodeList && !proposalTarget && !editor) {
          closeProjects();
        }
      }}
    >
      <GraphToolbar
        projectTitle={project.data.title}
        centerQuestion={center?.question ?? project.data.root.question}
        centeredOnTopic={centerId === rootId}
        projectsOpen={projectsOpen}
        canResetCenter={canArrange}
        canLink={currentGraph.nodes.length > 1}
        onToggleProjects={() => setProjectsOpen((open) => !open)}
        onShowNodeList={() => setShowNodeList(true)}
        onResetCenter={() => arrange(rootId)}
        onAddNode={() => setEditor("add")}
        onAddLink={() => {
          createEdge.reset();
          setEditor("link");
        }}
        onGenerateQuestions={() => { if (center) openProposal(center); }}
      />
      {error && (
        <p role="alert" className="border-b border-border bg-card px-4 py-2 text-sm text-destructive">
          {error.message}
        </p>
      )}
      {addedPrerequisites !== null && (
        <p role="status" className="border-b border-border bg-card px-4 py-2 text-sm text-muted-foreground">
          Added {addedPrerequisites} {addedPrerequisites === 1 ? "prerequisite" : "prerequisites"}.
        </p>
      )}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        <ProjectSidebar goal={project.data.goal} open={projectsOpen} onClose={closeProjects} showNavigation />
        <div className="min-w-0 flex-1">
          <nodeContextActions.Provider value={{
            openDetails,
            canArrange,
            setCenter: arrange,
            expand: (id) => {
              const node = currentGraph.nodes.find((entry) => entry.id === id);
              if (node) openProposal(node);
            },
            canDelete: canDeleteQuestion,
            delete: deleteQuestion,
          }}>
            <GraphCanvas
              projectId={projectId}
              rootId={rootId}
              graph={currentGraph}
              selectedNodeId={selectedNodeId}
              dialogOpen={Boolean(selectedNode || showNodeList || proposalTarget || editor)}
              canArrange={canArrange}
              arranging={arrangement.isPending}
              fitRequest={fitRequest}
              onArrange={() => arrange(centerId)}
              onNodeSelect={openDetails}
              onCreateEdge={addLink}
            />
          </nodeContextActions.Provider>
        </div>
      </div>
      {selectedNode && (
        <NodeDetailsDialog
          key={selectedNode.id}
          projectId={projectId}
          node={selectedNode}
          isRoot={selectedNode.id === rootId}
          isCenter={selectedNode.id === centerId}
          canSetCenter={canArrange}
          arranging={arrangement.isPending}
          arrangementError={arrangement.variables?.centerNodeId === selectedNode.id ? arrangement.error : null}
          section={selection?.section}
          deleting={deleteNode.isPending && deleteNode.variables?.nodeId === selectedNode.id}
          deleteError={deleteNode.variables?.nodeId === selectedNode.id ? deleteNode.error : null}
          onSetCenter={() => arrange(selectedNode.id)}
          onDelete={() => deleteQuestion(selectedNode.id)}
          onClose={() => setSelection(null)}
          onExpand={() => openProposal(selectedNode)}
        />
      )}
      {editor === "add" && <AddNodeDialog projectId={projectId} onClose={() => setEditor(null)} />}
      {editor === "link" && (
        <LinkNodesDialog
          nodes={currentGraph.nodes}
          edgeType={edgeType}
          pending={createEdge.isPending}
          error={createEdge.error}
          onEdgeTypeChange={(type) => {
            setEdgeType(type);
            createEdge.reset();
          }}
          onCreateLink={(from, to) => addLink(from, to, () => setEditor(null))}
          onClose={() => {
            setEditor(null);
            createEdge.reset();
          }}
        />
      )}
      {showNodeList && (
        <NodeListDialog
          nodes={currentGraph.nodes}
          rootId={rootId}
          centerId={centerId}
          selectedNodeId={selectedNodeId}
          onSelectNode={openDetails}
          onClose={() => setShowNodeList(false)}
        />
      )}
      {proposalTarget && (
        <ProposalDialog
          projectId={projectId}
          target={currentGraph.nodes.find((node) => node.id === proposalTarget.id) ?? proposalTarget}
          hasGoal={Boolean(project.data.goal)}
          isRoot={proposalTarget.id === rootId}
          nodes={currentGraph.nodes}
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
