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
import { CircleDot, Clock3, FileText, FolderOpen, GitFork, LoaderCircle, SlidersHorizontal, Sprout, Trash2 } from "lucide-react";
import { useContext } from "react";
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuTrigger } from "@/components/ui/context-menu";
import { masteryFreshness, masteryLabel } from "@/features/learning/mastery";
import { isMarkdownFilename, isTextAttachment } from "@/features/materials/attachment-kind";
import type { Attachment, ProjectMaterial } from "@/lib/attachments.gen";
import { cn } from "@/lib/utils";
import type { LayoutPoint, ProjectGraph } from "@/lib/graph.gen";
import { getCardAnchor, graphCardSize, graphInputHandle, graphOutputHandle } from "./graph-geometry";
import { nodeContextActions } from "./node-context-actions";
import type { PendingNode } from "./pending-questions";
import { NodeMarkdownFiles } from "./node-markdown-files";

export type QuestionNode = Node<{
  question: string;
  markdownFiles?: Attachment[];
  activity?: string;
  isCenter: boolean;
  isRoot: boolean;
  masteryLevel: number;
  isManualMastery: boolean;
  freshness: string;
}, "question">;
export type GraphEdge = Edge<{ points?: LayoutPoint[] }>;

function QuestionCard({ id, data, selected }: NodeProps<QuestionNode>) {
  const actions = useContext(nodeContextActions);
  const isStale = data.freshness === "Assessment stale";
  const card = (
    <div
      data-node-context-trigger
      data-mastery={data.masteryLevel}
      className={cn(
        "arbor-question-card",
        data.isRoot && "arbor-root-node",
        data.isCenter && "arbor-center-node",
        selected && "arbor-selected-node",
      )}
    >
      <Handle id={graphInputHandle} type="target" position={Position.Right} />
      {data.activity && (
        <span
          title={data.activity}
          aria-hidden="true"
          className="absolute -top-3.5 -right-3.5 grid size-6 place-items-center rounded-full bg-primary text-primary-foreground shadow-sm ring-2 ring-card"
        >
          <LoaderCircle className="size-4 motion-safe:animate-spin" />
        </span>
      )}
      <div className="flex items-start justify-between gap-2">
        <span className="line-clamp-2 min-w-0 wrap-anywhere" title={data.question}>{data.question}</span>
        {data.markdownFiles && <NodeMarkdownFiles nodeId={id} files={data.markdownFiles} />}
      </div>
      <span className="arbor-node-meta">
        <span className="mr-auto inline-flex items-center gap-1.5 text-(--mastery-accent)">
          <span className="size-1.5 rounded-full bg-current" aria-hidden="true" />
          {masteryLabel(data.masteryLevel)}
        </span>
        {data.isRoot && (
          <span className="arbor-root-badge" title="Project topic">
            <Sprout size={11} aria-hidden="true" />
            Topic
          </span>
        )}
        {data.isCenter && <span title="Graph center"><CircleDot size={13} aria-hidden="true" /></span>}
        {data.isManualMastery && <span title="Manual mastery"><SlidersHorizontal size={12} aria-hidden="true" /></span>}
        {isStale && <span title={data.freshness}><Clock3 size={13} aria-hidden="true" /></span>}
      </span>
      <Handle id={graphOutputHandle} type="source" position={Position.Left} />
    </div>
  );
  if (!actions) return card;
  const expansion = actions.expansion(id);

  return (
    <ContextMenu>
      <ContextMenuTrigger
        asChild
        onContextMenu={(event) => {
          event.currentTarget.closest<HTMLElement>(".react-flow__node")?.focus({ preventScroll: true });
        }}
      >
        {card}
      </ContextMenuTrigger>
      <ContextMenuContent
        aria-label={`Actions for ${data.question}`}
        onClick={(event) => event.stopPropagation()}
        onContextMenu={(event) => {
          event.preventDefault();
          event.stopPropagation();
        }}
        onKeyDown={(event) => {
          if (event.key === "Delete" || event.key === "Backspace") event.stopPropagation();
        }}
      >
        <ContextMenuItem onSelect={() => actions.openDetails(id)}>
          <FileText size={15} aria-hidden="true" /> Open node details
        </ContextMenuItem>
        <ContextMenuItem onSelect={() => actions.openDetails(id, "materials")}>
          <FolderOpen size={15} aria-hidden="true" /> Manage files
        </ContextMenuItem>
        {!data.isCenter && (
          <ContextMenuItem disabled={!actions.canArrange} onSelect={() => actions.setCenter(id)}>
            <CircleDot size={15} aria-hidden="true" /> Set as graph center
          </ContextMenuItem>
        )}
        <ContextMenuItem disabled={expansion.disabled} onSelect={() => actions.expand(id)}>
          <GitFork size={15} aria-hidden="true" /> {expansion.label}
        </ContextMenuItem>
        {!data.isRoot && (
          <>
            <ContextMenuSeparator />
            <ContextMenuItem disabled={!actions.canDelete(id)} className="text-destructive" onSelect={() => actions.delete(id)}>
              <Trash2 size={15} aria-hidden="true" /> Delete node
            </ContextMenuItem>
          </>
        )}
      </ContextMenuContent>
    </ContextMenu>
  );
}

function PrerequisiteRoute({ id, data, markerEnd, interactionWidth }: EdgeProps<GraphEdge>) {
  const points = data?.points ?? [];
  // Round orthogonal elbows only. Older saved layouts contain sampled curves.
  const path = points.map(({ x, y }, index) => {
    const a = points[index - 1];
    const b = points[index + 1];
    if (!a) return `M${x},${y}`;
    if (!b || !((a.x === x && b.y === y) || (a.y === y && b.x === x))) return `L${x},${y}`;
    const r = Math.min(10, Math.hypot(a.x - x, a.y - y) / 2, Math.hypot(b.x - x, b.y - y) / 2);
    const near = (p: LayoutPoint) => `${x + Math.sign(p.x - x) * r},${y + Math.sign(p.y - y) * r}`;
    return `L${near(a)} Q${x},${y} ${near(b)}`;
  }).join(" ");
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

function PendingCard({ data }: NodeProps<PendingNode>) {
  return (
    <div className="arbor-question-card arbor-pending-card">
      <span className="line-clamp-2 wrap-anywhere" title={data.question}>{data.question}</span>
      <span className="arbor-node-meta">
        <Clock3 size={12} aria-hidden="true" /> Pending review
      </span>
    </div>
  );
}

export const graphNodeTypes = { question: QuestionCard, pending: PendingCard };
export const graphEdgeTypes = { prerequisiteRoute: PrerequisiteRoute, floatingLink: FloatingLink };

export function toFlowNodes(graph: ProjectGraph, rootId: string, materials: ProjectMaterial[] = []): QuestionNode[] {
  const positions = new Map(graph.positions.map((position) => [position.nodeId, position]));
  const markdownByNode = new Map<string, Attachment[]>();
  for (const { nodeId, file } of materials) {
    if (!isTextAttachment(file) || !isMarkdownFilename(file.filename)) continue;
    const files = markdownByNode.get(nodeId);
    if (files) files.push(file);
    else markdownByNode.set(nodeId, [file]);
  }
  return graph.nodes.map((node): QuestionNode => {
    const position = positions.get(node.id);
    const markdownFiles = markdownByNode.get(node.id);
    const isCenter = node.id === graph.centerNodeId;
    const isRoot = node.id === rootId;
    const isManualMastery = node.manualMasteryLevel !== null;
    const freshness = masteryFreshness(node.answerRevision, node.masteryRevision);
    const role = isCenter ? "Graph center: " : isRoot ? "Project topic: " : "";
    return {
      id: node.id,
      type: "question",
      ...graphCardSize,
      position: { x: position?.canvasX ?? 0, y: position?.canvasY ?? 0 },
      data: { question: node.question, markdownFiles, isCenter, isRoot, masteryLevel: node.masteryLevel, isManualMastery, freshness },
      ariaLabel: `${role}${node.question} · Mastery ${masteryLabel(node.masteryLevel)}${isManualMastery ? " (Manual)" : ""}. ${freshness}.`,
      ariaRole: markdownFiles ? "group" : "button",
      domAttributes: { "aria-haspopup": "dialog", "aria-keyshortcuts": "Shift+F10" },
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
      type: points ? "prerequisiteRoute" : prerequisite ? "smoothstep" : "floatingLink",
      data: points ? { points } : undefined,
      ariaLabel: prerequisite ? `${from} is a prerequisite for ${to}` : `${from} is related to ${to}`,
      markerEnd: prerequisite ? { type: MarkerType.ArrowClosed, width: 14, height: 14 } : undefined,
      className: cn(!prerequisite && "arbor-related-edge", incident && "arbor-incident-edge", {
        "arbor-muted-edge": selectedNodeId !== null && !incident,
      }),
    };
  });
}
