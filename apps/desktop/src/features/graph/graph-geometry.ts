import type { LayoutPoint } from "@/lib/graph.gen";

export const graphCardSize = { width: 208, height: 84 };
export const graphInputHandle = "prerequisite-in";
export const graphOutputHandle = "prerequisite-out";

export function getCardAnchor(center: LayoutPoint, toward: LayoutPoint): LayoutPoint {
  const dx = toward.x - center.x;
  const dy = toward.y - center.y;
  const scale = Math.max(2 * Math.abs(dx) / graphCardSize.width, 2 * Math.abs(dy) / graphCardSize.height);
  if (scale === 0) return center;
  return { x: center.x + dx / scale, y: center.y + dy / scale };
}
