import {
  Background,
  Controls,
  ReactFlow,
  addEdge,
  useEdgesState,
  useNodesState,
  type Connection,
  type Edge as FlowEdge,
  type Node as FlowNode,
  type OnConnect,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { useCallback, useEffect } from "react";
import type { Edge, Node, ProjectGraph } from "@/lib/graph.gen";
import { useCreateEdge, useUpdateNodePosition } from "./queries";

interface GraphCanvasProps {
  projectId: string;
  graph: ProjectGraph;
  selectedNodeId: string | null;
  onNodeSelect: (nodeId: string | null) => void;
}

function graphToFlowNodes(
  nodes: Node[],
  positions: ProjectGraph["positions"]
): FlowNode[] {
  return nodes.map((node) => {
    const position = positions.find((p) => p.nodeId === node.id);
    return {
      id: node.id,
      type: "default",
      position: {
        x: position?.canvasX ?? 0,
        y: position?.canvasY ?? 0,
      },
      data: { label: node.question },
    };
  });
}

function graphToFlowEdges(edges: Edge[]): FlowEdge[] {
  return edges.map((edge) => ({
    id: edge.id,
    source: edge.fromNodeId,
    target: edge.toNodeId,
    type: edge.edgeType === "prerequisite" ? "default" : "step",
    animated: edge.edgeType === "related",
    style:
      edge.edgeType === "prerequisite"
        ? undefined
        : { stroke: "#64748b", strokeDasharray: "5,5" },
  }));
}

export function GraphCanvas({
  projectId,
  graph,
  selectedNodeId,
  onNodeSelect,
}: GraphCanvasProps) {
  const [nodes, setNodes, onNodesChange] = useNodesState<FlowNode>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<FlowEdge>([]);
  const updatePosition = useUpdateNodePosition(projectId);
  const createEdge = useCreateEdge(projectId);

  useEffect(() => {
    setNodes(graphToFlowNodes(graph.nodes, graph.positions));
    setEdges(graphToFlowEdges(graph.edges));
  }, [graph, setNodes, setEdges]);

  useEffect(() => {
    if (selectedNodeId) {
      setNodes((nds) =>
        nds.map((node) => ({
          ...node,
          selected: node.id === selectedNodeId,
        }))
      );
    }
  }, [selectedNodeId, setNodes]);

  const onConnect: OnConnect = useCallback(
    (connection: Connection) => {
      if (!connection.source || !connection.target) return;

      createEdge.mutate(
        {
          projectId,
          fromNodeId: connection.source,
          toNodeId: connection.target,
          edgeType: "prerequisite",
        },
        {
          onSuccess: (newEdge) => {
            setEdges((eds) =>
              addEdge(
                {
                  id: newEdge.id,
                  source: newEdge.fromNodeId,
                  target: newEdge.toNodeId,
                  type: "default",
                },
                eds
              )
            );
          },
          onError: (error) => {
            console.error("Failed to create edge:", error);
          },
        }
      );
    },
    [projectId, createEdge, setEdges]
  );

  const handleNodeDragStop = useCallback(
    (_event: unknown, node: FlowNode) => {
      updatePosition.mutate({
        projectId,
        nodeId: node.id,
        canvasX: node.position.x,
        canvasY: node.position.y,
      });
    },
    [projectId, updatePosition]
  );

  const handleNodeClick = useCallback(
    (_event: React.MouseEvent, node: FlowNode) => {
      onNodeSelect(node.id);
    },
    [onNodeSelect]
  );

  const handlePaneClick = useCallback(() => {
    onNodeSelect(null);
  }, [onNodeSelect]);

  return (
    <div className="h-full w-full">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        onNodeDragStop={handleNodeDragStop}
        onNodeClick={handleNodeClick}
        onPaneClick={handlePaneClick}
        fitView
        className="bg-background"
      >
        <Background />
        <Controls />
      </ReactFlow>
    </div>
  );
}
