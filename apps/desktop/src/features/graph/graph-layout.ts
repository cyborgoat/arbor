import type { LayoutPoint, NodePosition, ProjectGraph, SaveGraphLayoutInput } from "@/lib/graph.gen";

export const graphCardSize = { width: 208, height: 84 };
export const graphInputHandle = "prerequisite-in";
export const graphOutputHandle = "prerequisite-out";

type Arrangement = Omit<SaveGraphLayoutInput, "projectId">;
type RingNode = { id: string; parentId?: string };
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

function graphRings(graph: ProjectGraph, rootId: string): RingNode[][] {
  const neighbors = new Map(graph.nodes.map(({ id }) => [id, new Set<string>()]));
  for (const edge of graph.edges) {
    neighbors.get(edge.fromNodeId)?.add(edge.toNodeId);
    neighbors.get(edge.toNodeId)?.add(edge.fromNodeId);
  }

  const visited = new Set<string>();
  function componentRings(startId: string): RingNode[][] {
    const rings: RingNode[][] = [[{ id: startId }]];
    visited.add(startId);
    for (const ring of rings) {
      const next: RingNode[] = [];
      for (const { id } of ring) {
        for (const neighbor of neighbors.get(id) ?? []) {
          if (visited.has(neighbor)) continue;
          visited.add(neighbor);
          next.push({ id: neighbor, parentId: id });
        }
      }
      if (next.length) rings.push(next);
    }
    return rings;
  }

  const connected = componentRings(rootId);
  const disconnected: RingNode[][] = [];
  for (const { id } of graph.nodes) {
    if (visited.has(id)) continue;
    componentRings(id).forEach((ring, index) => {
      const output = disconnected[index] ?? (disconnected[index] = []);
      for (const node of ring) output.push(node);
    });
  }
  return connected.concat(disconnected);
}

function placeRings(rings: RingNode[][]): Map<string, Placement> {
  const placements = new Map<string, Placement>();
  let radius = 0;
  rings.forEach((ring, depth) => {
    const step = fullCircle / ring.length;
    if (depth > 0) {
      const minimumRadius = ring.length > 1 ? ringGap / (2 * Math.sin(step / 2)) : 0;
      radius = Math.max(radius + ringGap, minimumRadius);
    }

    // Keep the ring rotated toward its parent branches without crowding siblings.
    const rotation = ring.reduce((sum, { parentId }, index) => {
      const parent = parentId ? placements.get(parentId) : undefined;
      if (!parent?.radius) return sum;
      const offset = parent.angle - index * step;
      return { x: sum.x + Math.cos(offset), y: sum.y + Math.sin(offset) };
    }, { x: 0, y: 0 });
    const start = Math.hypot(rotation.x, rotation.y) > 1e-8 ? Math.atan2(rotation.y, rotation.x) : firstAngle;
    ring.forEach(({ id }, index) => {
      const angle = start + index * step;
      placements.set(id, { center: polarPoint(radius, angle), radius, angle });
    });
  });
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

function routeBetween(
  source: Placement,
  target: Placement,
  cards: readonly Placement[],
): LayoutPoint[] {
  const start = getCardAnchor(source.center, target.center);
  const end = getCardAnchor(target.center, source.center);
  const blocked = cards.some((card) =>
    card !== source && card !== target && intersectsCard(start, end, card.center));
  if (!blocked) return [start, end];

  // Every edge stays within one ring or joins adjacent rings. Use the empty
  // space between rings when a direct line would pass through another card.
  const radius = source.radius === target.radius
    ? source.radius + ringGap / 2
    : (source.radius + target.radius) / 2;
  const delta = Math.atan2(Math.sin(target.angle - source.angle), Math.cos(target.angle - source.angle));
  const maxStep = Math.min(Math.PI / 12, Math.sqrt(16 / radius));
  const steps = Math.max(1, Math.ceil(Math.abs(delta) / maxStep));
  const bendPoints = Array.from({ length: steps + 1 }, (_, index) =>
    polarPoint(radius, source.angle + delta * index / steps));
  return [
    getCardAnchor(source.center, bendPoints[0]),
    ...bendPoints,
    getCardAnchor(target.center, bendPoints[steps]),
  ];
}

export function arrangeGraph(graph: ProjectGraph, centerNodeId: string): Arrangement {
  const placements = placeRings(graphRings(graph, centerNodeId));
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
