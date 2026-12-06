import {
  Background,
  ControlButton,
  Controls,
  ReactFlow,
  getNodesBounds,
  useEdgesState,
  useNodesState,
  type OnBeforeDelete,
  type OnNodesChange,
  type ReactFlowInstance,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { useIsMutating } from "@tanstack/react-query";
import { Orbit } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import type { ProjectGraph } from "@/lib/graph.gen";
import { graphEdgeTypes, graphNodeTypes, toFlowEdges, toFlowNodes, type GraphEdge, type QuestionNode } from "./graph-elements";
import { graphCardSize } from "./graph-layout";
import { graphPositionKey, useDeleteEdge, useSaveGraphLayout, useUpdateNodePosition } from "./queries";

interface GraphCanvasProps {
  projectId: string;
  rootId: string;
  graph: ProjectGraph;
  selectedNodeId: string | null;
  dialogOpen: boolean;
  onNodeSelect: (nodeId: string | null) => void;
  onCreateEdge: (from: string, to: string) => void;
}

export function GraphCanvas({
  projectId, rootId, graph, selectedNodeId, dialogOpen, onNodeSelect, onCreateEdge,
}: GraphCanvasProps) {
  const graphNodes = useMemo(() => toFlowNodes(graph, rootId), [graph, rootId]);
  const [nodes, setNodes, onNodesChange] = useNodesState(graphNodes);
  const dragging = nodes.some((node) => node.dragging);
  const graphEdges = useMemo(() => toFlowEdges(graph, selectedNodeId, dragging), [graph, selectedNodeId, dragging]);
  const [edges, setEdges, onEdgesChange] = useEdgesState(graphEdges);
  const [flow, setFlow] = useState<ReactFlowInstance<QuestionNode, GraphEdge>>();
  const updatePosition = useUpdateNodePosition(projectId);
  const savingPosition = useIsMutating({ mutationKey: graphPositionKey(projectId) }) > 0;
  const arrangement = useSaveGraphLayout(projectId, rootId);
  const deleteEdges = useDeleteEdge(projectId);
  const selectedEdgeIds = edges.filter((edge) => edge.selected).map((edge) => edge.id);
  const canArrange = flow && graph.nodes.length > 1 && !dragging && !savingPosition && !arrangement.isPending;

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
      return graphEdges.map((edge) => ({ ...edge, selected: selection.has(edge.id) }));
    });
  }, [graphEdges, setEdges]);

  const removeEdges = useCallback((ids: string[]) => {
    if (ids.length && !deleteEdges.isPending) deleteEdges.mutate(ids);
  }, [deleteEdges]);

  const handleBeforeDelete: OnBeforeDelete<QuestionNode, GraphEdge> = useCallback(async ({ edges }) => {
    removeEdges(edges.map((edge) => edge.id));
    return false;
  }, [removeEdges]);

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

  function handleArrange() {
    if (!canArrange || !flow) return;
    arrangement.mutate(graph, {
      onSuccess: (positions) => {
        const bounds = getNodesBounds(positions.map(({ nodeId, canvasX, canvasY }) => ({
          id: nodeId,
          ...graphCardSize,
          position: { x: canvasX, y: canvasY },
          data: {},
        })));
        const halfWidth = Math.max(-bounds.x, bounds.x + bounds.width);
        const halfHeight = Math.max(-bounds.y, bounds.y + bounds.height);
        void flow.fitBounds(
          { x: -halfWidth, y: -halfHeight, width: 2 * halfWidth, height: 2 * halfHeight },
          { padding: 0.2 },
        );
      },
    });
  }

  const error = arrangement.error ?? deleteEdges.error ?? updatePosition.error;

  return (
    <div
      className="@container relative h-full w-full"
      onKeyDownCapture={(event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        const target = event.target;
        if (!(target instanceof HTMLElement) || target.getAttribute("aria-haspopup") !== "dialog") return;
        event.preventDefault();
        event.stopPropagation();
        target.click();
      }}
    >
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={graphNodeTypes}
        edgeTypes={graphEdgeTypes}
        onInit={setFlow}
        onNodesChange={handleNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={({ source, target }) => onCreateEdge(source, target)}
        onBeforeDelete={handleBeforeDelete}
        deleteKeyCode={dialogOpen ? null : ["Backspace", "Delete"]}
        onNodeClick={(event, node) => {
          if (event.currentTarget instanceof HTMLElement) event.currentTarget.focus({ preventScroll: true });
          onNodeSelect(node.id);
        }}
        onPaneClick={() => onNodeSelect(null)}
        nodesDraggable={!arrangement.isPending}
        minZoom={0.15}
        fitView
        fitViewOptions={{ maxZoom: 1.25, padding: 0.2 }}
        className="arbor-canvas"
      >
        <Background gap={24} size={1} />
        <Controls orientation="horizontal" aria-label="Graph view controls">
          <ControlButton
            type="button"
            className="arbor-arrange-control"
            disabled={!canArrange}
            onClick={handleArrange}
            title="Arrange graph"
            aria-label={arrangement.isPending ? "Arranging graph" : "Arrange graph"}
            aria-busy={arrangement.isPending}
          >
            <Orbit aria-hidden="true" />
            <span>{arrangement.isPending ? "Arranging…" : "Arrange graph"}</span>
          </ControlButton>
        </Controls>
      </ReactFlow>
      {(selectedEdgeIds.length > 0 || error) && (
        <div className="absolute top-3 right-3 z-10 max-w-[calc(100%-1.5rem)] space-y-2">
          {selectedEdgeIds.length > 0 && (
            <Button variant="outline" disabled={deleteEdges.isPending} onClick={() => removeEdges(selectedEdgeIds)}>
              {selectedEdgeIds.length === 1 ? "Remove link" : "Remove links"}
            </Button>
          )}
          {error && <p role="alert" className="rounded-md border border-border bg-card p-2 text-sm text-destructive">{error.message}</p>}
        </div>
      )}
    </div>
  );
}
