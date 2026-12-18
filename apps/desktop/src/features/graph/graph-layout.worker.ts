import type { ProjectGraph } from "@/lib/graph.gen";
import { arrangeGraph } from "./graph-layout";

// ELK installs its own worker handler at import time. Only accept Arbor's messages.
self.onmessage = ({ data }: MessageEvent<{ graph: ProjectGraph; centerNodeId: string }>) => {
  void arrangeGraph(data.graph, data.centerNodeId).then(
    (layout) => self.postMessage(layout),
    () => self.postMessage(null),
  );
};
