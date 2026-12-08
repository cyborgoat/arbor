import { expect, it } from "vitest";
import type { Edge, ProjectGraph } from "@/lib/graph.gen";
import { clampGraphDepth, fullGraphView, getGraphDepths, getVisibleNodeIds } from "./graph-visibility";

function node(id: string): ProjectGraph["nodes"][number] {
  return {
    id, question: id, notes: null, masteryLevel: 0, manualMasteryLevel: null, answerRevision: 0,
    masteryRevision: null, createdAt: "", updatedAt: "",
  };
}

function edge(fromNodeId: string, toNodeId: string, edgeType: Edge["edgeType"] = "prerequisite"): Edge {
  return { id: `${fromNodeId}-${toNodeId}`, fromNodeId, toNodeId, edgeType, createdAt: "" };
}

const centerNodeId = "center";
const graph = {
  centerNodeId,
  nodes: [
    centerNodeId, "parent", "second-parent", "ancestor", "shortcut",
    "subnode", "second-subnode", "shared-prerequisite", "deep-prerequisite",
    "sibling", "related", "unlinked",
  ].map(node),
  edges: [
    edge(centerNodeId, "parent"), edge(centerNodeId, "second-parent"),
    edge("parent", "ancestor"), edge("second-parent", "ancestor"),
    edge("ancestor", "shortcut"), edge(centerNodeId, "shortcut"),
    edge("subnode", centerNodeId), edge("second-subnode", centerNodeId),
    edge("shared-prerequisite", "subnode"), edge("shared-prerequisite", "second-subnode"),
    edge("deep-prerequisite", "shared-prerequisite"),
    edge("subnode", "sibling"),
    edge(centerNodeId, "related", "related"), edge("related", "parent", "related"),
  ],
};

it("counts shortest prerequisite steps along each branch from the active center", () => {
  const depths = getGraphDepths(graph);
  expect(depths.maxDepth).toBe(3);
  expect(depths.parents.get("ancestor")).toBe(2);
  expect(depths.parents.get("shortcut")).toBe(1);
  expect(depths.subnodes.get("shared-prerequisite")).toBe(2);
  expect(depths.subnodes.get("deep-prerequisite")).toBe(3);
  for (const id of ["sibling", "related", "unlinked"]) {
    expect(depths.parents.has(id)).toBe(false);
    expect(depths.subnodes.has(id)).toBe(false);
  }

  const recentered = getGraphDepths({ ...graph, centerNodeId: "subnode" });
  expect(recentered.parents.get(centerNodeId)).toBe(1);
  expect(recentered.parents.get("sibling")).toBe(1);
  expect(recentered.subnodes.get("shared-prerequisite")).toBe(1);
});

it("shows the whole project only at full depth with both branches enabled", () => {
  const depths = getGraphDepths(graph);
  expect(getVisibleNodeIds(graph, depths, fullGraphView)).toEqual(new Set(graph.nodes.map(({ id }) => id)));
  expect(getVisibleNodeIds(graph, depths, { ...fullGraphView, depth: 0 })).toEqual(new Set([centerNodeId]));
  expect(getVisibleNodeIds(graph, depths, { ...fullGraphView, depth: 1 })).toEqual(new Set([
    centerNodeId, "parent", "second-parent", "shortcut", "subnode", "second-subnode",
  ]));
  expect(getVisibleNodeIds(graph, depths, { ...fullGraphView, showParents: false })).toEqual(new Set([
    centerNodeId, "subnode", "second-subnode", "shared-prerequisite", "deep-prerequisite",
  ]));
  expect(getVisibleNodeIds(graph, depths, { ...fullGraphView, showSubnodes: false })).toEqual(new Set([
    centerNodeId, "parent", "second-parent", "ancestor", "shortcut",
  ]));
  expect(getVisibleNodeIds(graph, depths, { depth: null, showParents: false, showSubnodes: false })).toEqual(
    new Set([centerNodeId]),
  );
});

it("distinguishes full and center-only at zero prerequisite levels", () => {
  const relatedOnly = {
    centerNodeId,
    nodes: [node(centerNodeId), node("related")],
    edges: [edge(centerNodeId, "related", "related")],
  };
  const depths = getGraphDepths(relatedOnly);
  expect(depths.maxDepth).toBe(0);
  expect(depths.sliderMax).toBe(1);
  expect(getVisibleNodeIds(relatedOnly, depths, fullGraphView)).toEqual(new Set([centerNodeId, "related"]));
  expect(getVisibleNodeIds(relatedOnly, depths, { ...fullGraphView, depth: 0 })).toEqual(new Set([centerNodeId]));
  expect(getGraphDepths({ centerNodeId, nodes: [node(centerNodeId)], edges: [] }).sliderMax).toBe(0);
});

it("clamps a selected depth when graph edits shorten the branches", () => {
  const shortened = getGraphDepths({ ...graph, edges: graph.edges.filter(({ fromNodeId }) => fromNodeId !== "deep-prerequisite") });
  expect(shortened.maxDepth).toBe(2);
  expect(clampGraphDepth(1, shortened)).toBe(1);
  expect(clampGraphDepth(2, shortened)).toBeNull();
  expect(clampGraphDepth(null, shortened)).toBeNull();
  expect(clampGraphDepth(2, getGraphDepths({ ...graph, edges: [] }))).toBe(0);
});
