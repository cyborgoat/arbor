import { expect, it } from "vitest";
import type { Edge, LayoutPoint, ProjectGraph } from "@/lib/graph.gen";
import { graphCardSize, graphStructureChanged } from "./graph-geometry";
import { arrangeGraph } from "./graph-layout";
import { toFlowEdges, toFlowNodes } from "./graph-elements";

it("rearranges after structural edits without looping on layout saves or undoing a drag", async () => {
  const graph: ProjectGraph = {
    centerNodeId: "topic",
    nodes: ["topic", "a", "b"].map((id) => ({
      id, question: id, notes: null, createdAt: "", updatedAt: "",
      masteryLevel: 0, manualMasteryLevel: null, answerRevision: 0, masteryRevision: null,
    })),
    positions: ["topic", "a", "b"].map((nodeId) => ({ nodeId, canvasX: 0, canvasY: 0 })),
    edges: ["a", "b"].map((id) => ({
      id, fromNodeId: id, toNodeId: "topic", edgeType: "prerequisite", createdAt: "",
    })),
    layoutRoutes: [],
  };
  const before = { ...graph, nodes: graph.nodes.slice(0, 1), edges: [] };
  expect(graphStructureChanged(before, graph)).toBe(true);
  expect(graphStructureChanged(graph, before)).toBe(true);
  const linked: ProjectGraph = { ...graph, edges: [...graph.edges, {
    id: "ab", fromNodeId: "a", toNodeId: "b", edgeType: "related", createdAt: "",
  }] };
  expect(graphStructureChanged(graph, linked)).toBe(true);
  expect(graphStructureChanged(linked, graph)).toBe(true);
  expect(graphStructureChanged(graph, { ...graph, edges: graph.edges.map((edge) => ({ ...edge, edgeType: "related" })) })).toBe(true);

  const { positions, routes } = await arrangeGraph(linked, linked.centerNodeId);
  const saved = { ...linked, positions, layoutRoutes: routes };
  expect(graphStructureChanged(linked, saved)).toBe(false);
  expect(graphStructureChanged(saved, {
    ...saved, centerNodeId: "a", positions: graph.positions, layoutRoutes: [],
    nodes: saved.nodes.map((node) => ({ ...node, notes: "edit", masteryLevel: 2 })).reverse(),
    edges: [...saved.edges].reverse(),
  })).toBe(false);
  const types = (value: ProjectGraph, dragging = false) => toFlowEdges(value, null, dragging).map((edge) => edge.type);
  expect(types(linked)).toEqual(["smoothstep", "smoothstep", "floatingLink"]);
  expect(types(saved, true)).toEqual(types(linked));
  expect(types(saved)).toEqual(["prerequisiteRoute", "prerequisiteRoute", "floatingLink"]);
  expect(routes.some((route) => route.points.length > 2)).toBe(true);
});

it("shows only the Markdown files linked to each card, including shared notes", () => {
  const graph: ProjectGraph = {
    centerNodeId: "topic", edges: [], positions: [], layoutRoutes: [],
    nodes: ["topic", "a", "b"].map((id) => ({
      id, question: id, notes: null, createdAt: "", updatedAt: "",
      masteryLevel: 0, manualMasteryLevel: null, answerRevision: 0, masteryRevision: null,
    })),
  };
  const note = { id: "note", filename: "Notes.MD", mime: "text/plain", createdAt: "", size: 10, studyGuide: false };
  const guide = { ...note, id: "guide", filename: "Guide.markdown", studyGuide: true };
  const cards = toFlowNodes(graph, "topic", [
    { nodeId: "topic", file: note },
    { nodeId: "a", file: guide },
    { nodeId: "a", file: note },
    { nodeId: "b", file: { ...note, id: "text", filename: "Source.txt" } },
  ]);
  expect(cards.map(({ data }) => data.markdownFiles)).toEqual([[note], [guide, note], undefined]);
});

it("places shared prerequisites to the right of their dependents without overlapping cards", async () => {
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
  const { positions, routes } = await arrangeGraph(graph, "topic");
  const center = (id: string) => {
    const { canvasX, canvasY } = positions.find((position) => position.nodeId === id)!;
    return { x: canvasX + graphCardSize.width / 2, y: canvasY + graphCardSize.height / 2 };
  };
  for (const { fromNodeId, toNodeId } of edges) {
    expect(center(fromNodeId).x).toBeGreaterThan(center(toNodeId).x + graphCardSize.width);
  }
  expect(routes).toHaveLength(edges.length);
  for (const [index, id] of ids.entries()) {
    for (const other of ids.slice(index + 1)) {
      expect(Math.abs(center(id).x - center(other).x) >= graphCardSize.width
        || Math.abs(center(id).y - center(other).y) >= graphCardSize.height).toBe(true);
    }
  }
});

it("preserves the center, routes around cards and ignores related links for ranking", async () => {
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
  const { positions, routes } = await arrangeGraph(graph, "topic");
  expect(positions.map(({ nodeId }) => nodeId).sort()).toEqual([...ids].sort());
  expect(routes.map(({ edgeId }) => edgeId)).toEqual(edges.filter((edge) => edge.edgeType === "prerequisite").map((edge) => edge.id));

  const center = (id: string): LayoutPoint => {
    const { canvasX, canvasY } = positions.find((position) => position.nodeId === id)!;
    return { x: canvasX + graphCardSize.width / 2, y: canvasY + graphCardSize.height / 2 };
  };
  expect(center("topic")).toEqual({ x: 0, y: 0 });
  const withoutRelated = await arrangeGraph({
    ...graph, edges: edges.filter((edge) => edge.edgeType !== "related"),
  }, "topic");
  expect(withoutRelated.positions).toEqual(positions);

  for (const { edgeId, points } of routes) {
    const edge = edges.find((edge) => edge.id === edgeId)!;
    const from = center(edge.fromNodeId);
    const to = center(edge.toNodeId);
    expect(points[0].x).toBeCloseTo(from.x - graphCardSize.width / 2);
    expect(points.at(-1)!.x).toBeCloseTo(to.x + graphCardSize.width / 2);
    expect(Math.abs(points[0].y - from.y)).toBeLessThanOrEqual(graphCardSize.height / 2);
    expect(Math.abs(points.at(-1)!.y - to.y)).toBeLessThanOrEqual(graphCardSize.height / 2);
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

  const recentered = await arrangeGraph(graph, "iteration");
  expect(recentered.expectedCenterNodeId).toBe("topic");
  expect(recentered.centerNodeId).toBe("iteration");
  expect(recentered.positions.find(({ nodeId }) => nodeId === "iteration")).toEqual({
    nodeId: "iteration", canvasX: -graphCardSize.width / 2, canvasY: -graphCardSize.height / 2,
  });
  expect(recentered.positions.map(({ nodeId }) => nodeId).sort()).toEqual([...ids].sort());
  expect((await arrangeGraph({ ...graph, centerNodeId: "iteration" }, "topic")).positions).toEqual(positions);

  const cards = toFlowNodes({ ...graph, centerNodeId: "iteration" }, "topic");
  const mastery = ["Unexplored", "Recognized", "Understood", "Applied", "Transferred"];
  for (const [level, name] of mastery.entries()) {
    expect(cards[level].data.masteryLevel).toBe(level);
    expect(cards[level].ariaLabel).toContain(`Mastery ${level} · ${name}`);
  }
  expect(cards[0].ariaLabel).toMatch(/^Project topic: .*Unassessed\.$/);
  expect(cards[2].ariaLabel).toMatch(/^Graph center: .*Assessment stale\.$/);
});
