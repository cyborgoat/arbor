import { useEffect, useState } from "react";
import { useIsMutating, useQuery, useQueryClient } from "@tanstack/react-query";
import { getRouteApi } from "@tanstack/react-router";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { nodeAnswerKey } from "@/features/learning/queries";
import { ProjectNavigation } from "@/features/projects/project-sidebar";
import { projectDetails } from "@/features/projects/queries";
import type { EdgeType, Node as ProjectNode, ProjectGraph } from "@/lib/graph.gen";
import { materialSaveKey } from "@/features/materials/material-queries";
import { graphPositionKey, graphQuery, useCreateEdge, useDeleteNode, useSaveGraphLayout } from "./queries";
import { GraphCanvas } from "./graph-canvas";
import { AddNodeDialog, LinkNodesDialog } from "./graph-edit-dialog";
import { GraphToolbar } from "./graph-toolbar";
import { NodeDetailsDialog, type NodeDetailsSection } from "./node-details-dialog";
import { nodeContextActions } from "./node-context-actions";
import { NodeListDialog } from "./node-list-dialog";
import { ProposalDialog } from "./proposal-dialog";

const projectRoute = getRouteApi("/projects/$projectId");

export function GraphWorkspace({ projectId }: { projectId: string }) {
  const search = projectRoute.useSearch();
  const navigate = projectRoute.useNavigate();
  const graph = useQuery(graphQuery(projectId));
  const project = useQuery(projectDetails(projectId));
  const client = useQueryClient();
  const [localSelection, setSelection] = useState<{ nodeId: string; section?: NodeDetailsSection } | null>(null);
  // Material actions can target a question while the graph is already mounted.
  const selection = search.node ? { nodeId: search.node, section: search.section } : localSelection;
  const [picker, setPicker] = useState<"find" | "guide" | null>(null);
  const [editor, setEditor] = useState<"add" | "link" | null>(null);
  const [edgeType, setEdgeType] = useState<EdgeType>("prerequisite");
  const [proposalTarget, setProposalTarget] = useState<ProjectNode | null>(null);
  const [proposalRunning, setProposalRunning] = useState(false);
  const [pendingDeleteNodeId, setPendingDeleteNodeId] = useState<string | null>(null);
  const createEdge = useCreateEdge(projectId);
  const deleteNode = useDeleteNode(projectId, nodeDeleted);
  const arrangement = useSaveGraphLayout(projectId);
  const [fitRequest, setFitRequest] = useState<{ centerNodeId: string; positions: ProjectGraph["positions"] } | null>(null);
  const savingPosition = useIsMutating({ mutationKey: graphPositionKey(projectId) }) > 0;

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPicker((open) => open ? null : "find");
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  if (!graph.data || !project.data) {
    const error = graph.error ?? project.error;
    return (
      <main className="flex min-h-0 flex-1 flex-col items-center justify-center gap-4 p-6">
        {error ? (
          <>
            <p role="alert" className="text-sm text-destructive">{error.message}</p>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="compact"
                disabled={graph.isFetching || project.isFetching}
                onClick={() => {
                  void graph.refetch();
                  void project.refetch();
                }}
              >
                Try again
              </Button>
              <ProjectNavigation />
            </div>
          </>
        ) : (
          <div role="status" className="flex flex-col items-center gap-3">
            <Skeleton className="h-5 w-44" />
            <p className="text-sm text-muted-foreground">Opening project…</p>
          </div>
        )}
      </main>
    );
  }

  const currentGraph = graph.data;
  const selectedNodeId = selection?.nodeId ?? null;
  const selectedNode = currentGraph.nodes.find((node) => node.id === selectedNodeId);
  const pendingDeleteNode = currentGraph.nodes.find((node) => node.id === pendingDeleteNodeId) ?? null;
  const rootId = project.data.root.id;
  const centerId = currentGraph.centerNodeId;
  const center = currentGraph.nodes.find((node) => node.id === centerId);
  const canStartLayout = !savingPosition && !arrangement.isPending;
  const canArrange = canStartLayout && !deleteNode.isPending;
  const error = graph.error
    ?? (editor !== "link" ? createEdge.error : null)
    ?? (!selectedNode ? arrangement.error : null)
    ?? (deleteNode.variables?.nodeId !== selectedNodeId ? deleteNode.error : null);

  function openProposal(node: ProjectNode) {
    setProposalRunning(false);
    setProposalTarget(node);
  }

  function clearProjectSearch() {
    if (search.node || search.section) {
      void navigate({ search: {}, replace: true });
    }
  }

  function openDetails(nodeId: string | null, section?: NodeDetailsSection) {
    if (!arrangement.isPending) arrangement.reset();
    clearProjectSearch();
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
        if (search.node === centerNodeId) clearProjectSearch();
        setSelection((current) => current?.nodeId === centerNodeId ? null : current);
      },
    });
  }

  function canDeleteQuestion(nodeId: string) {
    return nodeId !== rootId && !arrangement.isPending && !deleteNode.isPending
      && client.isMutating({ mutationKey: nodeAnswerKey(nodeId) }) === 0
      && client.isMutating({
        predicate: (mutation) =>
          mutation.options.mutationKey?.[0] === materialSaveKey[0]
          && mutation.options.mutationKey?.[1] === nodeId,
      }) === 0;
  }

  function requestDeleteQuestion(nodeId: string) {
    if (canDeleteQuestion(nodeId)) {
      setPendingDeleteNodeId(nodeId);
    }
  }

  function confirmDeleteQuestion() {
    if (!pendingDeleteNodeId) return;
    const nodeId = pendingDeleteNodeId;
    setPendingDeleteNodeId(null);
    if (canDeleteQuestion(nodeId)) {
      deleteNode.mutate({ nodeId });
    }
  }

  function nodeDeleted(nodeId: string) {
    if (search.node === nodeId) clearProjectSearch();
    setSelection((current) => current?.nodeId === nodeId ? null : current);
    toast.success("Node deleted.");
    if (nodeId !== centerId) return;
    const updatedGraph = client.getQueryData(graphQuery(projectId).queryKey);
    if (updatedGraph?.centerNodeId === rootId) arrange(rootId, updatedGraph);
  }

  return (
    <main className="flex min-h-0 flex-1 flex-col" aria-labelledby="project-title">
      <GraphToolbar
        projectId={projectId}
        nodes={currentGraph.nodes}
        projectTitle={project.data.title}
        centerQuestion={center?.question ?? project.data.root.question}
        centeredOnTopic={centerId === rootId}
        canResetCenter={canArrange}
        canLink={currentGraph.nodes.length > 1}
        onShowNodeList={() => setPicker("find")}
        onStudyGuide={() => setPicker("guide")}
        onResetCenter={() => arrange(rootId)}
        onAddNode={() => setEditor("add")}
        onAddLink={() => {
          createEdge.reset();
          setEditor("link");
        }}
        onGenerateQuestions={() => { if (center) openProposal(center); }}
      />
      {error && (
        <p role="alert" className="border-b border-destructive/20 bg-destructive/5 px-4 py-2 text-xs font-medium text-destructive">
          {error.message}
        </p>
      )}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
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
            delete: requestDeleteQuestion,
          }}>
            <GraphCanvas
              projectId={projectId}
              rootId={rootId}
              graph={currentGraph}
              expandingNodeId={proposalRunning ? proposalTarget?.id : undefined}
              selectedNodeId={selectedNodeId}
              dialogOpen={Boolean(selectedNode || picker || proposalTarget || editor || pendingDeleteNodeId)}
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
          key={`${selectedNode.id}:${selection?.section ?? "mastery"}`}
          projectId={projectId}
          node={selectedNode}
          goal={project.data.goal}
          isRoot={selectedNode.id === rootId}
          isCenter={selectedNode.id === centerId}
          canSetCenter={canArrange}
          arranging={arrangement.isPending}
          arrangementError={arrangement.variables?.centerNodeId === selectedNode.id ? arrangement.error : null}
          section={selection?.section}
          deleting={deleteNode.isPending && deleteNode.variables?.nodeId === selectedNode.id}
          deleteError={deleteNode.variables?.nodeId === selectedNode.id ? deleteNode.error : null}
          onSetCenter={() => arrange(selectedNode.id)}
          onDelete={() => requestDeleteQuestion(selectedNode.id)}
          onClose={() => {
            clearProjectSearch();
            setSelection(null);
          }}
          onExpand={() => openProposal(selectedNode)}
        />
      )}
      {editor === "add" && <AddNodeDialog
          projectId={projectId}
          nodes={currentGraph.nodes}
          defaultLinkedNodeId={selectedNodeId ?? currentGraph.centerNodeId}
          onClose={() => setEditor(null)}
        />}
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
      {picker && (
        <NodeListDialog
          guideProjectId={picker === "guide" ? projectId : undefined}
          nodes={currentGraph.nodes}
          rootId={rootId}
          centerId={centerId}
          selectedNodeId={selectedNodeId}
          onSelectNode={openDetails}
          onClose={() => setPicker(null)}
        />
      )}
      {proposalTarget && (
        <ProposalDialog
          projectId={projectId}
          target={currentGraph.nodes.find((node) => node.id === proposalTarget.id) ?? proposalTarget}
          running={proposalRunning}
          onRunningChange={setProposalRunning}
          hasGoal={Boolean(project.data.goal)}
          isRoot={proposalTarget.id === rootId}
          nodes={currentGraph.nodes}
          onClose={() => setProposalTarget(null)}
          onAccepted={(count) => {
            toast.success(`Added ${count} ${count === 1 ? "prerequisite" : "prerequisites"}.`);
            setProposalTarget(null);
          }}
        />
      )}
      <AlertDialog open={Boolean(pendingDeleteNode)} onOpenChange={(open) => { if (!open) setPendingDeleteNodeId(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this node?</AlertDialogTitle>
            <AlertDialogDescription>
              {pendingDeleteNode
                ? `“${pendingDeleteNode.question}” and its edges in this project will be removed. Shared knowledge in other projects is preserved.`
                : "This node and its edges in this project will be removed."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className={buttonVariants({ variant: "destructive" })}
              onClick={confirmDeleteQuestion}
            >
              Delete node
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </main>
  );
}
