import type { ProjectGraph } from "@/lib/graph.gen";
import { arrangeGraph } from "./graph-layout";

self.addEventListener("message", ({ data }: MessageEvent<{ graph: ProjectGraph; rootId: string }>) => {
  self.postMessage(arrangeGraph(data.graph, data.rootId));
});
