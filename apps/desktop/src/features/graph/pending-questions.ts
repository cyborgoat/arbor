import { Position, type Node } from "@xyflow/react";
import type { LayoutPoint } from "@/lib/graph.gen";
import type { GraphEdge } from "./graph-elements";
import { graphCardSize, graphInputHandle, graphOutputHandle } from "./graph-geometry";
import type { QuestionReview } from "./question-generation";

export type PendingNode = Node<{
  question: string;
  targetId: string;
  suggestionId: string;
}, "pending">;

// Mirror the saved prerequisite column while keeping preview coordinates local.
function freePosition(target: LayoutPoint, occupied: LayoutPoint[]) {
  const x = target.x + graphCardSize.width + 76;
  for (let slot = 0; ; slot++) {
    const offset = Math.ceil(slot / 2) * (slot % 2 ? 1 : -1);
    const y = target.y + offset * (graphCardSize.height + 40);
    if (occupied.every((point) =>
      Math.abs(point.x - x) >= graphCardSize.width + 24 || Math.abs(point.y - y) >= graphCardSize.height + 24)) {
      return { x, y };
    }
  }
}

export function pendingQuestions(
  projectId: string,
  reviews: readonly QuestionReview[],
  saved: readonly { id: string; position: LayoutPoint }[],
  visible: ReadonlySet<string>,
) {
  const nodes: PendingNode[] = [];
  const edges: GraphEdge[] = [];
  const occupied = saved.map((node) => node.position);
  for (const review of reviews) {
    if (review.projectId !== projectId || !visible.has(review.nodeId)) continue;
    const target = saved.find((node) => node.id === review.nodeId);
    if (!target) continue;
    for (const draft of review.drafts) {
      const id = `pending-${draft.id}`;
      const question = draft.question.trim() || "Untitled question";
      const position = freePosition(target.position, occupied);
      occupied.push(position);
      nodes.push({
        id, type: "pending", position, ...graphCardSize,
        measured: graphCardSize,
        handles: [{
          type: "source", id: graphOutputHandle, position: Position.Left,
          x: 0, y: graphCardSize.height / 2, width: 0, height: 0,
        }],
        data: { question, targetId: target.id, suggestionId: draft.id },
        ariaLabel: `Pending question: ${question}. Review suggestion.`,
        ariaRole: "button", domAttributes: { "aria-haspopup": "dialog" },
        draggable: false, connectable: false, deletable: false, selectable: false, focusable: true,
      });
      edges.push({
        id: `link-${id}`, source: id, target: target.id, type: "smoothstep",
        sourceHandle: graphOutputHandle, targetHandle: graphInputHandle,
        className: "arbor-pending-edge", selectable: false, deletable: false, focusable: false,
        interactionWidth: 0,
      });
    }
  }
  return { nodes, edges };
}
