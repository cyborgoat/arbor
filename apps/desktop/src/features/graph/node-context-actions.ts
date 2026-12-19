import { createContext } from "react";
import type { NodeDetailsSection } from "./node-details-dialog";
import type { QuestionAction } from "./question-generation";

interface NodeContextActions {
  openDetails: (nodeId: string, section?: NodeDetailsSection) => void;
  canArrange: boolean;
  setCenter: (nodeId: string) => void;
  expansion: (nodeId: string) => QuestionAction;
  expand: (nodeId: string) => void;
  canDelete: (nodeId: string) => boolean;
  delete: (nodeId: string) => void;
}

export const nodeContextActions = createContext<NodeContextActions | null>(null);
