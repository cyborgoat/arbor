import type { LayoutPoint, NodePosition, ProjectGraph, SaveGraphLayoutInput } from "@/lib/graph.gen";

export const graphCardSize = { width: 208, height: 84 };
export const graphInputHandle = "prerequisite-in";
export const graphOutputHandle = "prerequisite-out";

type Arrangement = Omit<SaveGraphLayoutInput, "projectId">;
type TreeNode = { id: string; children: TreeNode[]; leaves: number; depth: number; angle: number };
type Placement = { center: LayoutPoint; radius: number; angle: number };

const fullCircle = 2 * Math.PI;
const firstAngle = -Math.PI / 2;
const ringGap = Math.hypot(graphCardSize.width, graphCardSize.height) + 32;

export function getCardAnchor(center: LayoutPoint, toward: LayoutPoint): LayoutPoint {
  const dx = toward.x - center.x;
  const dy = toward.y - center.y;
  const scale = Math.max(2 * Math.abs(dx) / graphCardSize.width, 2 * Math.abs(dy) / graphCardSize.height);
  if (scale === 0) return center;
  return { x: center.x + dx / scale, y: center.y + dy / scale };
}

function polarPoint(radius: number, angle: number): LayoutPoint {
  return { x: radius * Math.cos(angle), y: radius * Math.sin(angle) };
}

// Breadth-first spanning tree from the center. Projects are connected; any
// legacy disconnected component hangs off the center for placement only.
function spanningTree(graph: ProjectGraph, rootId: string): TreeNode {
  const neighbors = new Map(graph.nodes.map(({ id }) => [id, new Set<string>()]));
  for (const edge of graph.edges) {
    neighbors.get(edge.fromNodeId)?.add(edge.toNodeId);
    neighbors.get(edge.toNodeId)?.add(edge.fromNodeId);
  }

  const visited = new Set<string>();
  const grow = (startId: string, depth: number): TreeNode => {
    const root: TreeNode = { id: startId, children: [], leaves: 1, depth, angle: 0 };
    visited.add(startId);
    const queue = [root];
    for (const node of queue) {
      for (const neighbor of neighbors.get(node.id) ?? []) {
        if (visited.has(neighbor)) continue;
        visited.add(neighbor);
        const child: TreeNode = { id: neighbor, children: [], leaves: 1, depth: node.depth + 1, angle: 0 };
        node.children.push(child);
        queue.push(child);
      }
    }
    return root;
  };

  const root = grow(rootId, 0);
  for (const { id } of graph.nodes) {
    if (!visited.has(id)) root.children.push(grow(id, 1));
  }
  const countLeaves = (node: TreeNode): number => {
    node.leaves = node.children.length ? node.children.reduce((sum, child) => sum + countLeaves(child), 0) : 1;
    return node.leaves;
  };
  countLeaves(root);
  return root;
}

// Each node's children share the angular wedge of their parent, so a node's
// expansion stays beside it instead of spreading around the whole ring.
function placeTree(root: TreeNode): Map<string, Placement> {
  const levels: TreeNode[][] = [];
  const assign = (node: TreeNode, start: number, end: number) => {
    node.angle = (start + end) / 2;
    (levels[node.depth] ??= []).push(node);
    let cursor = start;
    for (const child of node.children) {
      const span = (end - start) * child.leaves / node.leaves;
      assign(child, cursor, cursor + span);
      cursor += span;
    }
  };
  assign(root, firstAngle, firstAngle + fullCircle);

  const placements = new Map<string, Placement>([[root.id, { center: { x: 0, y: 0 }, radius: 0, angle: 0 }]]);
  let radius = 0;
  for (const level of levels.slice(1)) {
    const angles = level.map(({ angle }) => angle).sort((a, b) => a - b);
    let gap = fullCircle;
    angles.forEach((angle, index) => {
      const next = index + 1 < angles.length ? angles[index + 1] : angles[0] + fullCircle;
      if (angles.length > 1) gap = Math.min(gap, next - angle);
    });
    const minimumRadius = angles.length > 1 ? ringGap / (2 * Math.sin(Math.min(gap, Math.PI) / 2)) : 0;
    radius = Math.max(radius + ringGap, minimumRadius);
    for (const { id, angle } of level) {
      placements.set(id, { center: polarPoint(radius, angle), radius, angle });
    }
  }
  return placements;
}

function intersectsCard(start: LayoutPoint, end: LayoutPoint, center: LayoutPoint): boolean {
  const halfX = (end.x - start.x) / 2;
  const halfY = (end.y - start.y) / 2;
  const offsetX = start.x + halfX - center.x;
  const offsetY = start.y + halfY - center.y;
  const width = graphCardSize.width / 2 + 6;
  const height = graphCardSize.height / 2 + 6;
  // Check the rectangle axes and the axis perpendicular to the segment.
  return Math.abs(offsetX) <= width + Math.abs(halfX)
    && Math.abs(offsetY) <= height + Math.abs(halfY)
    && Math.abs(offsetX * halfY - offsetY * halfX) <= width * Math.abs(halfY) + height * Math.abs(halfX);
}

function isClear(points: readonly LayoutPoint[], others: readonly Placement[]): boolean {
  return points.slice(1).every((end, index) =>
    others.every((card) => !intersectsCard(points[index], end, card.center)));
}

function routeBetween(source: Placement, target: Placement, cards: readonly Placement[]): LayoutPoint[] {
  const others = cards.filter((card) => card !== source && card !== target);
  const start = getCardAnchor(source.center, target.center);
  const end = getCardAnchor(target.center, source.center);
  if (isClear([start, end], others)) return [start, end];

  // Bend one quadratic curve around whatever blocks the straight line, trying
  // the smallest sideways offsets first.
  const midX = (source.center.x + target.center.x) / 2;
  const midY = (source.center.y + target.center.y) / 2;
  const dx = target.center.x - source.center.x;
  const dy = target.center.y - source.center.y;
  const length = Math.hypot(dx, dy);
  for (const bend of [0.2, 0.35, 0.5, 0.75, 1]) {
    for (const side of [1, -1]) {
      const control = { x: midX - side * dy * bend, y: midY + side * dx * bend };
      const from = getCardAnchor(source.center, control);
      const to = getCardAnchor(target.center, control);
      const steps = Math.max(8, Math.ceil(length * bend / 24));
      const curve = Array.from({ length: steps + 1 }, (_, index) => {
        const t = index / steps;
        const a = (1 - t) ** 2;
        const b = 2 * (1 - t) * t;
        const c = t ** 2;
        return { x: a * from.x + b * control.x + c * to.x, y: a * from.y + b * control.y + c * to.y };
      });
      if (isClear(curve, others)) return curve;
    }
  }
  return [start, end];
}

export function arrangeGraph(graph: ProjectGraph, centerNodeId: string): Arrangement {
  const placements = placeTree(spanningTree(graph, centerNodeId));
  const cards = [...placements.values()];
  const positions: NodePosition[] = [];
  for (const [nodeId, { center }] of placements) {
    positions.push({
      nodeId,
      canvasX: center.x - graphCardSize.width / 2,
      canvasY: center.y - graphCardSize.height / 2,
    });
  }
  const routes = graph.edges.filter((edge) => edge.edgeType === "prerequisite").map((edge) => {
    const source = placements.get(edge.fromNodeId);
    const target = placements.get(edge.toNodeId);
    if (!source || !target) throw new Error("Missing prerequisite node");
    return { edgeId: edge.id, points: routeBetween(source, target, cards) };
  });
  return {
    centerNodeId,
    expectedCenterNodeId: graph.centerNodeId,
    expectedEdgeIds: graph.edges.map(({ id }) => id),
    expectedPositions: graph.positions,
    positions,
    routes,
  };
}
