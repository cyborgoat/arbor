import { createContext, useContext, useState, type ReactNode } from "react";
import type { Viewport } from "@xyflow/react";
import type { GraphView } from "./graph-visibility";

type SessionView = {
  filters: GraphView & { centerNodeId: string };
  viewport: Viewport;
};

const GraphViewContext = createContext<{
  view?: SessionView;
  remember: (view: SessionView) => void;
} | null>(null);

// Lives across graph/file navigation, but resets when leaving the project.
export function GraphViewProvider({ children }: { children: ReactNode }) {
  const [view, remember] = useState<SessionView>();
  return <GraphViewContext.Provider value={{ view, remember }}>{children}</GraphViewContext.Provider>;
}

export function useGraphView() {
  return useContext(GraphViewContext);
}
