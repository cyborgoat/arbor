import { createContext } from "react";

export interface NodeContextActions {
  openDetails: (nodeId: string, section?: "attachments") => void;
  canArrange: boolean;
  setCenter: (nodeId: string) => void;
  expand: (nodeId: string) => void;
  canDelete: (nodeId: string) => boolean;
  delete: (nodeId: string) => void;
}

export const nodeContextActions = createContext<NodeContextActions | null>(null);
