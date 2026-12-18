import ELK, { type ElkNode } from "elkjs/lib/elk.bundled.js";
import type { LayoutPoint, ProjectGraph, SaveGraphLayoutInput } from "@/lib/graph.gen";
import { graphCardSize } from "./graph-geometry";

export type Arrangement = Omit<SaveGraphLayoutInput, "projectId">;

export async function arrangeGraph(graph: ProjectGraph, centerNodeId: string): Promise<Arrangement> {
  // Related links can cycle and must not affect prerequisite ranks.
  const input: ElkNode = {
    id: "project",
    layoutOptions: {
      "elk.algorithm": "layered",
      // Edges point back to dependents, so the topic expands to the right.
      "elk.direction": "LEFT",
      "elk.edgeRouting": "ORTHOGONAL",
      "elk.spacing.nodeNode": "40",
      "elk.layered.spacing.nodeNodeBetweenLayers": "76",
      "elk.layered.spacing.edgeNodeBetweenLayers": "24",
      "elk.spacing.componentComponent": "56",
    },
    children: graph.nodes.map(({ id }) => ({ id, ...graphCardSize })),
    edges: graph.edges.filter((edge) => edge.edgeType === "prerequisite").map((edge) => ({
      id: edge.id, sources: [edge.fromNodeId], targets: [edge.toNodeId],
    })),
  };
  const layout: ElkNode = await new ELK().layout(input);
  const center = layout.children?.find(({ id }) => id === centerNodeId);
  if (center?.x == null || center.y == null) throw new Error("Missing graph center");
  const originX = center.x + graphCardSize.width / 2;
  const originY = center.y + graphCardSize.height / 2;
  const translate = ({ x, y }: LayoutPoint) => ({ x: x - originX, y: y - originY });
  const positions = (layout.children ?? []).map(({ id, x, y }) => {
    if (x == null || y == null) throw new Error("Missing node position");
    return { nodeId: id, canvasX: x - originX, canvasY: y - originY };
  });
  const routes = (layout.edges ?? []).map(({ id, sections }) => {
    const section = sections?.[0];
    if (!section) throw new Error("Missing prerequisite route");
    const points = [section.startPoint, ...(section.bendPoints ?? []), section.endPoint];
    return { edgeId: id, points: points.map(translate) };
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
