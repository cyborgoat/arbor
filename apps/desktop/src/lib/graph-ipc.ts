import { invoke } from "@tauri-apps/api/core";
import type {
  CreateEdgeInput,
  CreateNodeInput,
  Edge,
  GraphError,
  Node,
  ProjectGraph,
  UpdateNodeInput,
  UpdateNodePositionInput,
} from "./graph.gen";

export async function getGraph(projectId: string): Promise<ProjectGraph> {
  return invoke<ProjectGraph>("get_graph", { projectId });
}

export async function createNode(input: CreateNodeInput): Promise<Node> {
  return invoke<Node>("create_node", { input });
}

export async function updateNode(input: UpdateNodeInput): Promise<Node> {
  return invoke<Node>("update_node", { input });
}

export async function updateNodePosition(
  input: UpdateNodePositionInput
): Promise<void> {
  return invoke<void>("update_node_position", { input });
}

export async function deleteNode(
  projectId: string,
  nodeId: string
): Promise<void> {
  return invoke<void>("delete_node", { projectId, nodeId });
}

export async function createEdge(input: CreateEdgeInput): Promise<Edge> {
  return invoke<Edge>("create_edge", { input });
}

export async function deleteEdge(
  projectId: string,
  edgeId: string
): Promise<void> {
  return invoke<void>("delete_edge", { projectId, edgeId });
}

export type { GraphError };
