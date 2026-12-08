import { invoke, isTauri, type InvokeArgs } from "@tauri-apps/api/core";
import type {
  CreateEdgeInput,
  CreateLinkedNodeInput,
  Edge,
  GraphError,
  Node,
  ProjectGraph,
  SaveGraphLayoutInput,
  UpdateNodeInput,
  UpdateNodePositionInput,
} from "./graph.gen";

const messages: Record<GraphError, string> = {
  invalidQuestion: "Enter a question of up to 500 characters.",
  invalidNotes: "Use 50,000 characters or fewer for notes.",
  invalidEdge: "Choose two different nodes.",
  cycleDetected: "This link would create a prerequisite cycle.",
  nodeNotFound: "This node could not be found.",
  edgeNotFound: "This link could not be found.",
  projectNotFound: "This project could not be found.",
  duplicateEdge: "This link already exists.",
  invalidLayout: "Arbor couldn’t save this arrangement. Try Arrange graph again.",
  layoutChanged: "The graph changed while it was being arranged. Try Arrange graph again.",
  wouldDisconnect: "Every question must stay linked to the rest of the project. Link it to another question first.",
  storage: "Arbor couldn’t save or load your graph. Try again.",
};

async function call<T>(command: string, args: InvokeArgs): Promise<T> {
  if (!isTauri()) {
    throw new Error("Open the Arbor desktop app to use your projects.");
  }
  try {
    return await invoke<T>(command, args);
  } catch (error) {
    const message = typeof error === "string" && Object.hasOwn(messages, error)
      ? messages[error as GraphError]
      : "Arbor couldn’t complete this graph request. Try again.";
    throw new Error(message, { cause: error });
  }
}

export async function getGraph(projectId: string): Promise<ProjectGraph> {
  return call<ProjectGraph>("get_graph", { projectId });
}

export async function createNode(input: CreateLinkedNodeInput): Promise<Node> {
  return call<Node>("create_node", { input });
}

export async function updateNode(input: UpdateNodeInput): Promise<Node> {
  return call<Node>("update_node", { input });
}

export async function updateNodePosition(
  input: UpdateNodePositionInput
): Promise<void> {
  return call<void>("update_node_position", { input });
}

export async function saveGraphLayout(input: SaveGraphLayoutInput): Promise<void> {
  return call<void>("save_graph_layout", { input });
}

export async function deleteNode(
  projectId: string,
  nodeId: string
): Promise<void> {
  return call<void>("delete_node", { projectId, nodeId });
}

export async function createEdge(input: CreateEdgeInput): Promise<Edge> {
  return call<Edge>("create_edge", { input });
}

export async function deleteEdge(
  projectId: string,
  edgeId: string
): Promise<void> {
  return call<void>("delete_edge", { projectId, edgeId });
}
