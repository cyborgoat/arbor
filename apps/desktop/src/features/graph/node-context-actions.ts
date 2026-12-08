import { createContext } from "react";
import type { NodeDetailsSection } from "./node-details-drawer";

interface NodeContextActions {
  openDetails: (nodeId: string, section?: NodeDetailsSection) => void;
  canArrange: boolean;
  setCenter: (nodeId: string) => void;
  expand: (nodeId: string) => void;
  canDelete: (nodeId: string) => boolean;
  delete: (nodeId: string) => void;
}

export const nodeContextActions = createContext<NodeContextActions | null>(null);
