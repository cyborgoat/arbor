export const masteryLevels = ["Unexplored", "Recognized", "Understood", "Applied", "Transferred"];

export function masteryLabel(level: number) {
  return `${level} · ${masteryLevels[level]}`;
}

export function masteryFreshness(revision: number, masteryRevision: number | null) {
  if (masteryRevision === null) return "Unassessed";
  return masteryRevision === revision ? "Current" : "Assessment stale";
}
