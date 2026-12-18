import type { ProjectMaterial } from "@/lib/attachments.gen";
import { attachmentKindLabel } from "@/features/materials/attachment-kind";

export const materialTypes = ["All types", "Study guide", "Note", "Text", "Image", "PDF"] as const;
export const materialSorts = ["Newest first", "Oldest first", "Name A–Z"] as const;
export type MaterialSort = typeof materialSorts[number];

export function filterMaterials(
  files: ProjectMaterial[],
  nodes: ReadonlyMap<string, { question: string }>,
  filter: { search: string; type: string; nodeId?: string; sort: MaterialSort },
) {
  const query = filter.search.trim().toLowerCase();
  return files.filter(({ file, nodeId }) => {
    const node = nodes.get(nodeId);
    if (!node || (filter.nodeId && nodeId !== filter.nodeId)) return false;
    if (filter.type !== "All types" && attachmentKindLabel(file) !== filter.type) return false;
    return !query || file.filename.toLowerCase().includes(query) || node.question.toLowerCase().includes(query);
  }).sort((a, b) => {
    if (filter.sort !== "Name A–Z") {
      const delta = Date.parse(a.file.createdAt) - Date.parse(b.file.createdAt);
      if (delta) return filter.sort === "Newest first" ? -delta : delta;
    }
    return a.file.filename.localeCompare(b.file.filename, undefined, { numeric: true });
  });
}
