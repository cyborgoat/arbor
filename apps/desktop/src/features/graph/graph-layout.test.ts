import { expect, it } from "vitest";
import type { Edge, LayoutPoint, ProjectGraph } from "@/lib/graph.gen";
import { arrangeGraph, graphCardSize } from "./graph-layout";
import { toFlowNodes } from "./graph-elements";

it("keeps every expansion inside its parent's wedge and never routes around the whole ring", () => {
  const edge = (from: string, to: string): Edge => ({
    id: `${from}-${to}`, fromNodeId: from, toNodeId: to, edgeType: "prerequisite", createdAt: "",
  });
  const ids = ["topic", "a", "b", "c", "a1", "a2", "b1", "a1x", "a1y", "b1x"];
  const edges = [
    edge("a", "topic"), edge("b", "topic"), edge("c", "topic"),
    edge("a1", "a"), edge("a2", "a"), edge("b1", "b"),
    edge("a1x", "a1"), edge("a1y", "a1"), edge("b1x", "b1"),
    edge("a2", "b1"), edge("a1x", "b1x"),
  ];
  const graph: ProjectGraph = {
    centerNodeId: "topic",
    nodes: ids.map((id) => ({
      id, question: id, notes: null, createdAt: "", updatedAt: "",
      masteryLevel: 0, manualMasteryLevel: null, answerRevision: 0, masteryRevision: null,
    })),
    positions: ids.map((nodeId) => ({ nodeId, canvasX: 0, canvasY: 0 })),
    edges,
    layoutRoutes: [],
  };
  const { positions, routes } = arrangeGraph(graph, "topic");
  const center = (id: string) => {
    const { canvasX, canvasY } = positions.find((position) => position.nodeId === id)!;
    return { x: canvasX + graphCardSize.width / 2, y: canvasY + graphCardSize.height / 2 };
  };
  const angle = (id: string) => Math.atan2(center(id).y, center(id).x);
  const difference = (first: string, second: string) => {
    const delta = Math.abs(angle(first) - angle(second)) % (2 * Math.PI);
    return Math.min(delta, 2 * Math.PI - delta);
  };
  // Descendants sit closer in angle to their own parent than to a sibling branch.
  expect(difference("a1x", "a1")).toBeLessThan(difference("a1x", "b1"));
  expect(difference("a1y", "a1")).toBeLessThan(difference("a1y", "c"));
  expect(difference("b1x", "b1")).toBeLessThan(difference("b1x", "a1"));

  const outer = Math.max(...ids.map((id) => Math.hypot(center(id).x, center(id).y)));
  for (const { edgeId, points } of routes) {
    // No route may wander beyond the ring of cards or loop around the center.
    for (const point of points) expect(Math.hypot(point.x, point.y)).toBeLessThanOrEqual(outer + graphCardSize.width);
    const { fromNodeId: from, toNodeId: to } = edges.find(({ id }) => id === edgeId)!;
    const length = points.reduce((sum, point, index) => index ? sum + Math.hypot(point.x - points[index - 1].x, point.y - points[index - 1].y) : 0, 0);
    expect(length).toBeLessThan(Math.hypot(center(from).x - center(to).x, center(from).y - center(to).y) * 2);
  }
});

it("arranges questions in rings around the topic and routes around intervening cards", () => {
  const ids = ["topic", "recursion", "iteration", "base cases", "unlinked", "unlinked detail"];
  const edges: Edge[] = [
    { id: "recursion-topic", fromNodeId: "recursion", toNodeId: "topic", edgeType: "prerequisite", createdAt: "" },
    { id: "iteration-topic", fromNodeId: "iteration", toNodeId: "topic", edgeType: "prerequisite", createdAt: "" },
    { id: "recursion-iteration", fromNodeId: "recursion", toNodeId: "iteration", edgeType: "prerequisite", createdAt: "" },
    { id: "base-recursion", fromNodeId: "base cases", toNodeId: "recursion", edgeType: "prerequisite", createdAt: "" },
    { id: "base-iteration", fromNodeId: "base cases", toNodeId: "iteration", edgeType: "prerequisite", createdAt: "" },
    { id: "related-link", fromNodeId: "base cases", toNodeId: "unlinked", edgeType: "related", createdAt: "" },
    { id: "related", fromNodeId: "unlinked", toNodeId: "unlinked detail", edgeType: "related", createdAt: "" },
  ];
  const graph: ProjectGraph = {
    centerNodeId: "topic",
    nodes: ids.map((id, index) => ({
      id, question: id, notes: null, createdAt: "", updatedAt: "",
      masteryLevel: index % 5, manualMasteryLevel: null, answerRevision: 2, masteryRevision: index ? 1 : null,
    })),
    positions: ids.map((nodeId) => ({ nodeId, canvasX: 0, canvasY: 0 })),
    edges,
    layoutRoutes: [],
  };
  const { positions, routes } = arrangeGraph(graph, "topic");
  expect(positions.map(({ nodeId }) => nodeId).sort()).toEqual([...ids].sort());
  expect(routes.map(({ edgeId }) => edgeId)).toEqual(edges.filter((edge) => edge.edgeType === "prerequisite").map((edge) => edge.id));

  const center = (id: string): LayoutPoint => {
    const { canvasX, canvasY } = positions.find((position) => position.nodeId === id)!;
    return { x: canvasX + graphCardSize.width / 2, y: canvasY + graphCardSize.height / 2 };
  };
  const radius = (id: string) => Math.hypot(center(id).x, center(id).y);
  expect(center("topic")).toEqual({ x: 0, y: 0 });
  expect(radius("recursion")).toBeCloseTo(radius("iteration"));
  expect(radius("base cases")).toBeGreaterThan(radius("recursion"));
  expect(radius("unlinked")).toBeGreaterThan(radius("base cases"));
  expect(radius("unlinked detail")).toBeGreaterThan(radius("unlinked"));
  expect(routes.find(({ edgeId }) => edgeId === "recursion-iteration")!.points.length).toBeGreaterThan(2);

  for (const { edgeId, points } of routes) {
    const edge = edges.find((edge) => edge.id === edgeId)!;
    const endpoints = [[points[0], center(edge.fromNodeId)], [points.at(-1)!, center(edge.toNodeId)]];
    for (const [point, card] of endpoints) {
      expect(Math.max(
        2 * Math.abs(point.x - card.x) / graphCardSize.width,
        2 * Math.abs(point.y - card.y) / graphCardSize.height,
      )).toBeCloseTo(1);
    }
    const otherCards = ids.filter((id) => id !== edge.fromNodeId && id !== edge.toNodeId).map(center);
    for (const [index, end] of points.slice(1).entries()) {
      const start = points[index];
      // Sample the polyline at most four canvas pixels apart.
      const steps = Math.max(1, Math.ceil(Math.hypot(end.x - start.x, end.y - start.y) / 4));
      for (let step = 0; step <= steps; step++) {
        const x = start.x + step / steps * (end.x - start.x);
        const y = start.y + step / steps * (end.y - start.y);
        expect(otherCards.every((card) =>
          Math.abs(x - card.x) > graphCardSize.width / 2 || Math.abs(y - card.y) > graphCardSize.height / 2,
        )).toBe(true);
      }
    }
  }

  const recentered = arrangeGraph(graph, "iteration");
  expect(recentered.expectedCenterNodeId).toBe("topic");
  expect(recentered.centerNodeId).toBe("iteration");
  expect(recentered.positions.find(({ nodeId }) => nodeId === "iteration")).toEqual({
    nodeId: "iteration", canvasX: -graphCardSize.width / 2, canvasY: -graphCardSize.height / 2,
  });
  expect(recentered.positions.map(({ nodeId }) => nodeId).sort()).toEqual([...ids].sort());
  expect(arrangeGraph({ ...graph, centerNodeId: "iteration" }, "topic").positions).toEqual(positions);

  const cards = toFlowNodes({ ...graph, centerNodeId: "iteration" }, "topic");
  const mastery = ["Unexplored", "Recognized", "Understood", "Applied", "Transferred"];
  for (const [level, name] of mastery.entries()) {
    expect(cards[level].data.masteryLevel).toBe(level);
    expect(cards[level].ariaLabel).toContain(`Mastery ${level} · ${name}`);
  }
  expect(cards[0].ariaLabel).toMatch(/^Project topic: .*Unassessed\.$/);
  expect(cards[2].ariaLabel).toMatch(/^Graph center: .*Assessment stale\.$/);
});
