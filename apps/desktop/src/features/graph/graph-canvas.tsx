import {
  Background,
  ControlButton,
  Controls,
  ReactFlow,
  getNodesBounds,
  getViewportForBounds,
  useEdgesState,
  useNodesState,
  type OnBeforeDelete,
  type OnNodesChange,
  type ReactFlowInstance,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { useMutationState, useQuery } from "@tanstack/react-query";
import { Network, Trash2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { openContextMenu } from "@/components/ui/context-menu";
import { Button } from "@/components/ui/button";
import { assessmentKey } from "@/features/learning/queries";
import { getStudyGuidePendingSnapshot, subscribeStudyGuidePending } from "@/features/learning/study-guide-pending";
import { projectMaterials } from "@/features/materials/material-queries";
import { useAppPreferences } from "@/features/settings/preferences";
import type { NodePosition, ProjectGraph } from "@/lib/graph.gen";
import { graphEdgeTypes, graphNodeTypes, toFlowEdges, toFlowNodes, type GraphEdge, type QuestionNode } from "./graph-elements";
import { GraphExpansionControls } from "./graph-expansion-controls";
import { useGraphView } from "./graph-view";
import { graphCardSize } from "./graph-geometry";
import { clampGraphDepth, fullGraphView, getGraphDepths, getVisibleNodeIds } from "./graph-visibility";
import { useDeleteEdge, useUpdateNodePosition } from "./queries";

const fitPadding = { top: 84, bottom: 68, x: 32 };

interface GraphCanvasProps {
  projectId: string;
  rootId: string;
  graph: ProjectGraph;
  expandingNodeId?: string;
  selectedNodeId: string | null;
  dialogOpen: boolean;
  canArrange: boolean;
  arranging: boolean;
  fitRequest: { centerNodeId: string; positions: NodePosition[] } | null;
  onArrange: () => void;
  onNodeSelect: (nodeId: string | null) => void;
  onCreateEdge: (from: string, to: string) => void;
}

export function GraphCanvas({
  projectId, rootId, graph, expandingNodeId, selectedNodeId, dialogOpen, canArrange, arranging, fitRequest,
  onArrange, onNodeSelect, onCreateEdge,
}: GraphCanvasProps) {
  const depths = useMemo(() => getGraphDepths(graph), [graph]);
  const { showCanvasGrid } = useAppPreferences();
  const session = useGraphView();
  const [initial] = useState(() => session?.view?.filters.centerNodeId === graph.centerNodeId ? session.view : undefined);
  const [savedView, setView] = useState(() => initial?.filters ?? { ...fullGraphView, centerNodeId: graph.centerNodeId });
  const depth = clampGraphDepth(savedView.depth, depths);
  let view = savedView;
  if (savedView.centerNodeId !== graph.centerNodeId) {
    view = { ...fullGraphView, centerNodeId: graph.centerNodeId };
    setView(view);
  } else if (depth !== savedView.depth) {
    view = { ...savedView, depth };
    setView(view);
  }
  const visibleNodeIds = useMemo(() => getVisibleNodeIds(graph, depths, view), [graph, depths, view]);
  const visibleEdgeIds = useMemo(() => new Set(graph.edges
    .filter(({ fromNodeId, toNodeId }) => visibleNodeIds.has(fromNodeId) && visibleNodeIds.has(toNodeId))
    .map(({ id }) => id)), [graph.edges, visibleNodeIds]);

  const { data: materials } = useQuery(projectMaterials(projectId));
  const graphNodes = useMemo(() => toFlowNodes(graph, rootId, materials), [graph, rootId, materials]);
  const [nodes, setNodes, onNodesChange] = useNodesState(graphNodes);
  const guides = useSyncExternalStore(subscribeStudyGuidePending, getStudyGuidePendingSnapshot);
  const assessments = useMutationState({
    filters: { mutationKey: assessmentKey, status: "pending" },
    select: (mutation) => mutation.options.mutationKey?.[1],
  });
  const canvasNodes = useMemo(() => nodes.map((node) => {
    if (!visibleNodeIds.has(node.id)) return { ...node, hidden: true, selected: false };
    const activity = [
      guides.has(node.id) && "Generating study guide",
      assessments.includes(node.id) && "Assessing answer",
      expandingNodeId === node.id && "Generating prerequisites",
    ].filter(Boolean).join(" · ");
    if (!activity) return node;
    return { ...node, ariaLabel: `${node.ariaLabel} ${activity}.`, data: { ...node.data, activity } };
  }), [nodes, visibleNodeIds, guides, assessments, expandingNodeId]);
  const dragging = nodes.some((node) => node.dragging);
  const [hovered, setHovered] = useState<string | null>(null);
  const [focused, setFocused] = useState<string | null>(null);
  const highlight = selectedNodeId ?? hovered ?? focused;
  const graphEdges = useMemo(() => toFlowEdges(graph, highlight, dragging), [graph, highlight, dragging]);
  const [edges, setEdges, onEdgesChange] = useEdgesState(graphEdges);
  const canvasEdges = useMemo(() => edges.map((edge) =>
    visibleEdgeIds.has(edge.id) ? edge : { ...edge, hidden: true, selected: false }), [edges, visibleEdgeIds]);
  const [flow, setFlow] = useState<ReactFlowInstance<QuestionNode, GraphEdge>>();
  const lastFit = useRef<typeof fitRequest | undefined>(initial ? null : undefined);
  const previousCount = useRef(graph.nodes.length);
  const canvas = useRef<HTMLDivElement>(null);
  const updatePosition = useUpdateNodePosition(projectId);
  const deleteEdges = useDeleteEdge(projectId);
  const selectedEdgeIds = canvasEdges.filter((edge) => edge.selected).map((edge) => edge.id);

  useEffect(() => {
    setNodes((current) => {
      const previous = new Map(current.map((node) => [node.id, node]));
      return graphNodes.map((node) => {
        const local = previous.get(node.id);
        return {
          ...local,
          ...node,
          position: local?.dragging ? local.position : node.position,
          selected: node.id === selectedNodeId,
        };
      });
    });
  }, [graphNodes, selectedNodeId, setNodes]);

  useEffect(() => {
    setEdges((current) => {
      const selection = new Set(current.filter((edge) => edge.selected).map((edge) => edge.id));
      return graphEdges.map((edge) => ({ ...edge, selected: visibleEdgeIds.has(edge.id) && selection.has(edge.id) }));
    });
  }, [graphEdges, setEdges, visibleEdgeIds]);

  const removeEdges = useCallback((ids: string[]) => {
    if (ids.length && !deleteEdges.isPending) deleteEdges.mutate(ids);
  }, [deleteEdges]);

  const handleBeforeDelete: OnBeforeDelete<QuestionNode, GraphEdge> = useCallback(async ({ edges }) => {
    removeEdges(edges.filter((edge) => visibleEdgeIds.has(edge.id)).map((edge) => edge.id));
    return false;
  }, [removeEdges, visibleEdgeIds]);

  const handleNodesChange: OnNodesChange<QuestionNode> = (changes) => {
    onNodesChange(changes);
    for (const change of changes) {
      if (change.type === "position" && change.dragging === false && change.position) {
        updatePosition.mutate({
          projectId, nodeId: change.id, canvasX: change.position.x, canvasY: change.position.y,
        });
      }
    }
  };

  useEffect(() => {
    if (!flow || !canvas.current) return;
    const addedNodes = graph.nodes.length > previousCount.current;
    previousCount.current = graph.nodes.length;
    if (!addedNodes && lastFit.current === fitRequest) return;
    const { positions } = addedNodes ? graph : fitRequest ?? graph;
    lastFit.current = fitRequest;
    const visiblePositions = positions.filter(({ nodeId }) => visibleNodeIds.has(nodeId));
    if (!visiblePositions.length) return;
    const bounds = getNodesBounds(visiblePositions.map(({ nodeId, canvasX, canvasY }) => ({
      id: nodeId,
      ...graphCardSize,
      position: { x: canvasX, y: canvasY },
      data: {},
    })));
    const { clientWidth, clientHeight } = canvas.current;
    void flow.setViewport(getViewportForBounds(
      bounds, clientWidth, clientHeight, 0.15, 1.25, fitPadding,
    ));
  }, [fitRequest, flow, graph, visibleNodeIds]);

  const error = deleteEdges.error ?? updatePosition.error;

  return (
    <div
      ref={canvas}
      className="@container relative h-full w-full"
      onFocusCapture={(event) => {
        setFocused(event.target.closest<HTMLElement>(".react-flow__node")?.dataset.id ?? null);
      }}
      onBlurCapture={() => setFocused(null)}
      onKeyDownCapture={(event) => {
        const target = event.target;
        if (!(target instanceof HTMLElement) || target.getAttribute("aria-haspopup") !== "dialog") return;
        if (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) {
          const trigger = target.querySelector<HTMLElement>("[data-node-context-trigger]");
          if (!trigger) return;
          const bounds = trigger.getBoundingClientRect();
          event.preventDefault();
          event.stopPropagation();
          openContextMenu(trigger, bounds.left + bounds.width / 2, bounds.top + bounds.height / 2);
          return;
        }
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        event.stopPropagation();
        target.click();
      }}
    >
      <ReactFlow
        nodes={canvasNodes}
        edges={canvasEdges}
        nodeTypes={graphNodeTypes}
        edgeTypes={graphEdgeTypes}
        defaultViewport={initial?.viewport}
        onInit={setFlow}
        onMoveEnd={(_, viewport) => session?.remember({ viewport, filters: view })}
        onNodesChange={handleNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={({ source, target }) => onCreateEdge(source, target)}
        onBeforeDelete={handleBeforeDelete}
        deleteKeyCode={dialogOpen ? null : ["Backspace", "Delete"]}
        onNodeMouseEnter={(_, node) => setHovered(node.id)}
        onNodeMouseLeave={() => setHovered(null)}
        onNodeClick={(event, node) => {
          setHovered(null);
          if (event.currentTarget instanceof HTMLElement) event.currentTarget.focus({ preventScroll: true });
          onNodeSelect(node.id);
        }}
        onNodeContextMenu={(event) => {
          if (event.defaultPrevented) return;
          const trigger = event.currentTarget.querySelector<HTMLElement>("[data-node-context-trigger]");
          if (!trigger) return;
          event.preventDefault();
          openContextMenu(trigger, event.clientX, event.clientY);
        }}
        onPaneClick={() => onNodeSelect(null)}
        nodesDraggable={!arranging}
        minZoom={0.15}
        proOptions={{ hideAttribution: true }}
        className="arbor-canvas"
      >
        {showCanvasGrid && <Background gap={24} size={1} />}
        <Controls orientation="horizontal" aria-label="Graph view controls" fitViewOptions={{ includeHiddenNodes: false, padding: fitPadding, maxZoom: 1.25 }}>
          <ControlButton
            type="button"
            className="arbor-arrange-control"
            disabled={!canArrange || dragging || !flow}
            onClick={onArrange}
            title="Arrange graph"
            aria-label={arranging ? "Arranging graph" : "Arrange graph"}
            aria-busy={arranging}
          >
            <Network className="-rotate-90" aria-hidden="true" />
          </ControlButton>
        </Controls>
        <GraphExpansionControls
          maxDepth={depths.maxDepth}
          sliderMax={depths.sliderMax}
          view={view}
          onChange={(options) => {
            const filters = { ...options, centerNodeId: graph.centerNodeId };
            setView(filters);
            if (flow) session?.remember({ filters, viewport: flow.getViewport() });
          }}
        />
      </ReactFlow>
      {(selectedEdgeIds.length > 0 || error) && (
        <div className="animate-in fade-in-0 slide-in-from-top-1 absolute top-3 right-3 z-10 flex max-w-[calc(100%-1.5rem)] flex-col items-end gap-2 duration-150">
          {selectedEdgeIds.length > 0 && (
            <div className="rounded-xl border border-border/85 bg-card/92 p-1 shadow-md backdrop-blur-md">
              <Button
                size="compact"
                variant="ghost"
                className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                disabled={deleteEdges.isPending}
                onClick={() => removeEdges(selectedEdgeIds)}
              >
                <Trash2 className="size-3.5" aria-hidden="true" />
                {selectedEdgeIds.length === 1 ? "Remove link" : `Remove ${selectedEdgeIds.length} links`}
              </Button>
            </div>
          )}
          {error && (
            <p role="alert" className="rounded-xl border border-destructive/25 bg-card/95 px-3 py-2 text-xs font-medium text-destructive shadow-md backdrop-blur-md">
              {error.message}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
