import {
  Background,
  Controls,
  MarkerType,
  ReactFlow,
  useEdgesState,
  useNodesState,
  type Edge as FlowEdge,
  type Node as FlowNode,
  type OnBeforeDelete,
  type OnNodesChange,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { useCallback, useEffect } from "react";
import { Button } from "@/components/ui/button";
import type { ProjectGraph } from "@/lib/graph.gen";
import { useDeleteEdge, useUpdateNodePosition } from "./queries";

interface GraphCanvasProps {
  projectId: string;
  rootId: string;
  graph: ProjectGraph;
  selectedNodeId: string | null;
  onNodeSelect: (nodeId: string | null) => void;
  onCreateEdge: (from: string, to: string) => void;
}

function toFlowNodes(graph: ProjectGraph, rootId: string): FlowNode[] {
  const positions = new Map(graph.positions.map((position) => [position.nodeId, position]));
  return graph.nodes.map((node) => {
    const position = positions.get(node.id);
    const isRoot = node.id === rootId;
    return {
      id: node.id,
      position: { x: position?.canvasX ?? 0, y: position?.canvasY ?? 0 },
      data: { label: <span className="line-clamp-3 wrap-anywhere" title={node.question}>{node.question}</span> },
      ariaLabel: isRoot ? `Root: ${node.question}` : node.question,
      className: isRoot ? "arbor-root-node" : undefined,
      deletable: false,
    };
  });
}

function toFlowEdges(graph: ProjectGraph): FlowEdge[] {
  const questions = new Map(graph.nodes.map((node) => [node.id, node.question]));
  return graph.edges.map((edge) => {
    const from = questions.get(edge.fromNodeId);
    const to = questions.get(edge.toNodeId);
    const prerequisite = edge.edgeType === "prerequisite";
    return {
      id: edge.id,
      source: edge.fromNodeId,
      target: edge.toNodeId,
      type: prerequisite ? "default" : "step",
      ariaLabel: prerequisite ? `${from} is a prerequisite for ${to}` : `${from} is related to ${to}`,
      markerEnd: prerequisite ? { type: MarkerType.ArrowClosed } : undefined,
      style: prerequisite ? undefined : { strokeDasharray: "5,5" },
    };
  });
}

export function GraphCanvas({
  projectId, rootId, graph, selectedNodeId, onNodeSelect, onCreateEdge,
}: GraphCanvasProps) {
  const [nodes, setNodes, onNodesChange] = useNodesState<FlowNode>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<FlowEdge>([]);
  const updatePosition = useUpdateNodePosition(projectId);
  const deleteEdges = useDeleteEdge(projectId);
  const selectedEdgeIds = edges.filter((edge) => edge.selected).map((edge) => edge.id);

  useEffect(() => {
    setNodes((current) => {
      const previous = new Map(current.map((node) => [node.id, node]));
      return toFlowNodes(graph, rootId).map((node) => {
        const local = previous.get(node.id);
        return {
          ...local,
          ...node,
          position: local?.dragging ? local.position : node.position,
          selected: node.id === selectedNodeId,
        };
      });
    });
  }, [graph, rootId, selectedNodeId, setNodes]);

  useEffect(() => {
    setEdges((current) => {
      const selection = new Set(current.filter((edge) => edge.selected).map((edge) => edge.id));
      return toFlowEdges(graph).map((edge) => ({ ...edge, selected: selection.has(edge.id) }));
    });
  }, [graph, setEdges]);

  const removeEdges = useCallback((ids: string[]) => {
    if (ids.length && !deleteEdges.isPending) deleteEdges.mutate(ids);
  }, [deleteEdges]);

  const handleBeforeDelete: OnBeforeDelete<FlowNode, FlowEdge> = useCallback(async ({ edges }) => {
    removeEdges(edges.map((edge) => edge.id));
    return false;
  }, [removeEdges]);

  const handleNodesChange: OnNodesChange<FlowNode> = (changes) => {
    onNodesChange(changes);
    for (const change of changes) {
      if (change.type === "position" && change.dragging === false && change.position) {
        updatePosition.mutate({
          projectId, nodeId: change.id, canvasX: change.position.x, canvasY: change.position.y,
        });
      }
    }
  };

  const error = deleteEdges.error ?? updatePosition.error;

  return (
    <div className="relative h-full w-full">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        onNodesChange={handleNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={({ source, target }) => onCreateEdge(source, target)}
        onBeforeDelete={handleBeforeDelete}
        deleteKeyCode={["Backspace", "Delete"]}
        onNodeClick={(_event, node) => onNodeSelect(node.id)}
        onPaneClick={() => onNodeSelect(null)}
        fitView
        fitViewOptions={{ maxZoom: 1.25 }}
        className="arbor-canvas"
      >
        <Background />
        <Controls aria-label="Graph zoom and fit controls" />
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
