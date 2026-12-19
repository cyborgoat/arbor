import type { LayoutPoint, ProjectGraph } from "@/lib/graph.gen";

export const graphCardSize = { width: 208, height: 84 };
export const graphInputHandle = "prerequisite-in";
export const graphOutputHandle = "prerequisite-out";

// Positions, routes and learning updates must never retrigger the layout worker.
export function graphStructureChanged(previous: ProjectGraph, next: ProjectGraph) {
  if (previous.nodes.length !== next.nodes.length || previous.edges.length !== next.edges.length) return true;
  if (previous.nodes !== next.nodes) {
    const ids = new Set(previous.nodes.map((node) => node.id));
    if (next.nodes.some((node) => !ids.has(node.id))) return true;
  }
  if (previous.edges === next.edges) return false;
  const edges = new Map(previous.edges.map((edge) => [edge.id, edge]));
  return next.edges.some(({ id, fromNodeId, toNodeId, edgeType }) => {
    const prior = edges.get(id);
    return !prior || prior.fromNodeId !== fromNodeId || prior.toNodeId !== toNodeId || prior.edgeType !== edgeType;
  });
}

export function getCardAnchor(center: LayoutPoint, toward: LayoutPoint): LayoutPoint {
  const dx = toward.x - center.x;
  const dy = toward.y - center.y;
  const scale = Math.max(2 * Math.abs(dx) / graphCardSize.width, 2 * Math.abs(dy) / graphCardSize.height);
  if (scale === 0) return center;
  return { x: center.x + dx / scale, y: center.y + dy / scale };
}
