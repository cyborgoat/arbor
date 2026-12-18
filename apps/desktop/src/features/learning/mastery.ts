export const masteryLevels = [
  { name: "Unexplored", description: "You haven’t shown what you know about this topic yet." },
  { name: "Recognized", description: "You can identify key terms or recall basic facts." },
  { name: "Understood", description: "You can explain the idea and why it works in your own words." },
  { name: "Applied", description: "You can use the idea to solve a familiar problem on your own." },
  { name: "Transferred", description: "You can use the idea in a new situation and explain why it fits." },
];

export function masteryLabel(level: number) {
  return `${level} · ${masteryLevels[level].name}`;
}

export const progressThreshold = 3;

export function projectProgress(nodes: readonly { masteryLevel: number }[]) {
  const counts = masteryLevels.map(() => 0);
  for (const { masteryLevel } of nodes) counts[masteryLevel]++;
  const total = nodes.length;
  const completed = counts.slice(progressThreshold).reduce((sum, count) => sum + count, 0);
  return { counts, completed, total, percent: total ? Math.round(completed * 100 / total) : 0 };
}

export function masteryFreshness(revision: number, masteryRevision: number | null) {
  if (masteryRevision === null) return "Unassessed";
  return masteryRevision === revision ? "Current" : "Assessment stale";
}
