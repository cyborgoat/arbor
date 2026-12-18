import { expect, it } from "vitest";
import type { ProjectMaterial } from "@/lib/attachments.gen";
import { filterMaterials } from "./material-list";

const nodes = new Map([["a", { question: "What is attention?" }], ["b", { question: "KV cache" }]]);
const files: ProjectMaterial[] = [
  { nodeId: "a", file: { id: "shared", filename: "Notes.md", mime: "text/plain", createdAt: "2026-01-01", studyGuide: false, size: 7 } },
  { nodeId: "b", file: { id: "shared", filename: "Notes.md", mime: "text/plain", createdAt: "2026-02-01", studyGuide: false, size: 7 } },
  { nodeId: "b", file: { id: "guide", filename: "Attention.md", mime: "text/plain", createdAt: "2026-03-01", studyGuide: true, size: 64 } },
];
const all = { type: "All types", search: "", sort: "Newest first" } as const;

it("finds filenames and linked questions, keeping separate links to shared files", () => {
  expect(filterMaterials(files, nodes, { ...all, search: " ATTenTion " })).toEqual([files[2], files[0]]);
  expect(filterMaterials(files, nodes, { ...all, search: "notes.md" })).toEqual([files[1], files[0]]);
  expect(filterMaterials(files, nodes, { ...all, nodeId: "a", type: "Study guide" })).toEqual([]);
  expect(filterMaterials(files, nodes, { ...all, nodeId: "b", type: "Note" })).toEqual([files[1]]);
  expect(filterMaterials(files, nodes, { ...all, type: "Study guide", search: "cache" })).toEqual([files[2]]);
});

it("sorts without mutating the cache and skips removed nodes", () => {
  expect(filterMaterials(files, nodes, all)).toEqual([...files].reverse());
  expect(filterMaterials(files, nodes, { ...all, sort: "Oldest first" })).toEqual(files);
  expect(filterMaterials(files, nodes, { ...all, sort: "Name A–Z" })).toEqual([files[2], files[0], files[1]]);
  expect(filterMaterials(files, new Map([["a", nodes.get("a")!]]), all)).toEqual([files[0]]);
});
