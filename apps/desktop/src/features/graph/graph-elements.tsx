import {
  BaseEdge,
  Handle,
  MarkerType,
  Position,
  useInternalNode,
  type Edge,
  type EdgeProps,
  type Node,
  type NodeProps,
} from "@xyflow/react";
import { cn } from "@/lib/utils";
import type { LayoutPoint, ProjectGraph } from "@/lib/graph.gen";
import { getCardAnchor, graphCardSize, graphInputHandle, graphOutputHandle } from "./graph-layout";

export type QuestionNode = Node<{ question: string; isRoot: boolean }, "question">;
export type GraphEdge = Edge<{ points?: LayoutPoint[] }>;

function QuestionCard({ data, selected }: NodeProps<QuestionNode>) {
  return (
    <div className={cn("arbor-question-card", data.isRoot && "arbor-root-node", selected && "arbor-selected-node")}>
      <Handle id={graphInputHandle} type="target" position={Position.Top} />
      <span className="line-clamp-3 wrap-anywhere" title={data.question}>{data.question}</span>
      <Handle id={graphOutputHandle} type="source" position={Position.Bottom} />
    </div>
  );
}

function PrerequisiteRoute({ id, data, markerEnd, interactionWidth }: EdgeProps<GraphEdge>) {
  const points = data?.points ?? [];
  const path = points.map(({ x, y }, index) => `${index === 0 ? "M" : "L"}${x},${y}`).join(" ");
  return <BaseEdge id={id} path={path} markerEnd={markerEnd} interactionWidth={interactionWidth} />;
}

function FloatingLink({ id, source, target, sourceX, sourceY, targetX, targetY, markerEnd, interactionWidth }: EdgeProps<GraphEdge>) {
  const sourceNode = useInternalNode(source);
  const targetNode = useInternalNode(target);
  const sourcePosition = sourceNode?.internals.positionAbsolute;
  const targetPosition = targetNode?.internals.positionAbsolute;
  if (!sourcePosition || !targetPosition) {
    return <BaseEdge id={id} path={`M${sourceX},${sourceY} L${targetX},${targetY}`} markerEnd={markerEnd} interactionWidth={interactionWidth} />;
  }
  const sourceCenter = { x: sourcePosition.x + graphCardSize.width / 2, y: sourcePosition.y + graphCardSize.height / 2 };
  const targetCenter = { x: targetPosition.x + graphCardSize.width / 2, y: targetPosition.y + graphCardSize.height / 2 };
  const start = getCardAnchor(sourceCenter, targetCenter);
  const end = getCardAnchor(targetCenter, sourceCenter);
  return <BaseEdge id={id} path={`M${start.x},${start.y} L${end.x},${end.y}`} markerEnd={markerEnd} interactionWidth={interactionWidth} />;
}

export const graphNodeTypes = { question: QuestionCard };
export const graphEdgeTypes = { prerequisiteRoute: PrerequisiteRoute, floatingLink: FloatingLink };

export function toFlowNodes(graph: ProjectGraph, rootId: string): QuestionNode[] {
  const positions = new Map(graph.positions.map((position) => [position.nodeId, position]));
  return graph.nodes.map((node): QuestionNode => {
    const position = positions.get(node.id);
    const isRoot = node.id === rootId;
    return {
      id: node.id,
      type: "question",
      ...graphCardSize,
      position: { x: position?.canvasX ?? 0, y: position?.canvasY ?? 0 },
      data: { question: node.question, isRoot },
      ariaLabel: isRoot ? `Root: ${node.question}` : node.question,
      ariaRole: "button",
      domAttributes: { "aria-haspopup": "dialog" },
      deletable: false,
    };
  });
}

export function toFlowEdges(graph: ProjectGraph, selectedNodeId: string | null, dragging: boolean): GraphEdge[] {
  const questions = new Map(graph.nodes.map((node) => [node.id, node.question]));
  const routes = new Map(dragging ? [] : graph.layoutRoutes.map((route) => [route.edgeId, route.points]));
  return graph.edges.map((edge) => {
    const from = questions.get(edge.fromNodeId);
    const to = questions.get(edge.toNodeId);
    const prerequisite = edge.edgeType === "prerequisite";
    const points = routes.get(edge.id);
    const incident = edge.fromNodeId === selectedNodeId || edge.toNodeId === selectedNodeId;
    return {
      id: edge.id,
      source: edge.fromNodeId,
      target: edge.toNodeId,
      sourceHandle: graphOutputHandle,
      targetHandle: graphInputHandle,
      type: points ? "prerequisiteRoute" : "floatingLink",
      data: points ? { points } : undefined,
      ariaLabel: prerequisite ? `${from} is a prerequisite for ${to}` : `${from} is related to ${to}`,
      markerEnd: prerequisite ? { type: MarkerType.ArrowClosed, width: 14, height: 14 } : undefined,
      className: cn(!prerequisite && "arbor-related-edge", incident && "arbor-incident-edge", {
        "arbor-muted-edge": selectedNodeId !== null && !incident,
      }),
    };
  });
}
