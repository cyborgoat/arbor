import type { ProjectGraph } from "@/lib/graph.gen";

type GraphLinks = Pick<ProjectGraph, "centerNodeId" | "nodes" | "edges">;

export interface GraphView {
  depth: number | null;
  showParents: boolean;
  showSubnodes: boolean;
}

export const fullGraphView: GraphView = { depth: null, showParents: true, showSubnodes: true };

function distancesFrom(centerId: string, links: Map<string, string[]>) {
  const distances = new Map([[centerId, 0]]);
  const queue = [{ id: centerId, depth: 0 }];
  let maxDepth = 0;

  for (const { id, depth } of queue) {
    for (const nextId of links.get(id) ?? []) {
      if (distances.has(nextId)) continue;
      maxDepth = depth + 1;
      distances.set(nextId, maxDepth);
      queue.push({ id: nextId, depth: maxDepth });
    }
  }
  return { distances, maxDepth };
}

export function getGraphDepths({ centerNodeId, nodes, edges }: GraphLinks) {
  const parents = new Map(nodes.map(({ id }) => [id, [] as string[]]));
  const subnodes = new Map(nodes.map(({ id }) => [id, [] as string[]]));
  for (const { edgeType, fromNodeId, toNodeId } of edges) {
    if (edgeType !== "prerequisite") continue;
    parents.get(fromNodeId)?.push(toNodeId);
    subnodes.get(toNodeId)?.push(fromNodeId);
  }

  const parentBranch = distancesFrom(centerNodeId, parents);
  const subnodeBranch = distancesFrom(centerNodeId, subnodes);
  const maxDepth = Math.max(parentBranch.maxDepth, subnodeBranch.maxDepth);
  return {
    parents: parentBranch.distances,
    subnodes: subnodeBranch.distances,
    maxDepth,
    // Keep center-only and full project distinct in graphs without prerequisite levels.
    sliderMax: maxDepth || (nodes.length > 1 ? 1 : 0),
  };
}

type GraphDepths = ReturnType<typeof getGraphDepths>;

export function clampGraphDepth(depth: GraphView["depth"], { maxDepth }: GraphDepths) {
  if (depth === null || (maxDepth > 0 && depth >= maxDepth)) return null;
  return Math.min(depth, maxDepth);
}

export function getVisibleNodeIds(
  { centerNodeId, nodes }: Pick<GraphLinks, "centerNodeId" | "nodes">,
  depths: GraphDepths,
  { depth, showParents, showSubnodes }: GraphView,
) {
  if (depth === null && showParents && showSubnodes) return new Set(nodes.map(({ id }) => id));

  const visible = new Set([centerNodeId]);
  const limit = depth ?? depths.maxDepth;
  const enabledBranches = [
    ...(showParents ? [depths.parents] : []),
    ...(showSubnodes ? [depths.subnodes] : []),
  ];
  for (const branch of enabledBranches) {
    for (const [id, distance] of branch) {
      if (distance <= limit) visible.add(id);
    }
  }
  return visible;
}
