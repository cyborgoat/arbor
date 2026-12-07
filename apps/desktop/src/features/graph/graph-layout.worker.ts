import type { ProjectGraph } from "@/lib/graph.gen";
import { arrangeGraph } from "./graph-layout";

self.addEventListener("message", ({ data }: MessageEvent<{ graph: ProjectGraph; centerNodeId: string }>) => {
  self.postMessage(arrangeGraph(data.graph, data.centerNodeId));
});
