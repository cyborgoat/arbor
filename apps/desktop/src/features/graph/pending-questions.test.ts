import { describe, expect, it } from "vitest";
import { graphCardSize } from "./graph-geometry";
import { pendingQuestions } from "./pending-questions";
import type { QuestionReview } from "./question-generation";

const review: QuestionReview = {
  runId: "run", projectId: "p", nodeId: "a", question: "What is light?", proposalId: "proposal", added: 0,
  drafts: ["energy", "color", "frequency", "wavelength"].map((id) => ({
    id, question: `What is ${id}?`, rationale: "Basics", candidates: [], accepted: true,
  })),
};
const saved = [
  { id: "a", position: { x: 0, y: 0 } },
  { id: "b", position: { x: 284, y: 0 } },
];

describe("pending questions on the graph", () => {
  it("only shows suggestions for visible targets in this project", () => {
    const reviews = [review, { ...review, projectId: "other" }, { ...review, nodeId: "b" }];
    const preview = pendingQuestions("p", reviews, saved, new Set(["a"]));
    expect(preview.nodes).toHaveLength(4);
    expect(preview.edges).toHaveLength(4);
    for (const [index, node] of preview.nodes.entries()) {
      expect(node).toMatchObject({
        type: "pending", draggable: false, connectable: false, deletable: false,
        data: { targetId: "a", suggestionId: review.drafts[index].id },
      });
      expect(preview.edges[index]).toMatchObject({ source: node.id, target: "a", deletable: false, selectable: false });
    }
    expect(pendingQuestions("p", reviews, saved, new Set())).toEqual({ nodes: [], edges: [] });
  });

  it("leaves room for saved cards and other previews", () => {
    const { nodes } = pendingQuestions("p", [review], saved, new Set(["a"]));
    const occupied = saved.map((node) => node.position);
    for (const { position } of nodes) {
      expect(occupied.every(({ x, y }) => Math.abs(position.x - x) >= graphCardSize.width
        || Math.abs(position.y - y) >= graphCardSize.height)).toBe(true);
      occupied.push(position);
    }
  });
});
