// Generated from Rust IPC types. See AGENTS.md.

export type CreateLinkedNodeInput = { projectId: string, question: string, linkedNodeId: string, edgeType: EdgeType, canvasX: number | null, canvasY: number | null, };

export type UpdateNodeInput = { nodeId: string, question: string | null, notes: string | null, };

export type UpdateNodePositionInput = { projectId: string, nodeId: string, canvasX: number, canvasY: number, };

export type CreateEdgeInput = { projectId: string, fromNodeId: string, toNodeId: string, edgeType: EdgeType, };

export type EdgeType = "prerequisite" | "related";

export type Node = { id: string, question: string, notes: string | null, masteryLevel: number, manualMasteryLevel: number | null, answerRevision: number, masteryRevision: number | null, createdAt: string, updatedAt: string, };

export type NodePosition = { nodeId: string, canvasX: number, canvasY: number, };

export type LayoutPoint = { x: number, y: number, };

export type LayoutRoute = { edgeId: string, points: Array<LayoutPoint>, };

export type SaveGraphLayoutInput = { projectId: string, centerNodeId: string, expectedCenterNodeId: string, expectedEdgeIds: Array<string>, expectedPositions: Array<NodePosition>, positions: Array<NodePosition>, routes: Array<LayoutRoute>, };

export type Edge = { id: string, fromNodeId: string, toNodeId: string, edgeType: EdgeType, createdAt: string, };

export type ProjectGraph = { centerNodeId: string, nodes: Array<Node>, positions: Array<NodePosition>, edges: Array<Edge>, layoutRoutes: Array<LayoutRoute>, };

export type GraphError = "invalidQuestion" | "invalidNotes" | "invalidEdge" | "cycleDetected" | "nodeNotFound" | "edgeNotFound" | "projectNotFound" | "duplicateEdge" | "invalidLayout" | "layoutChanged" | "wouldDisconnect" | "storage";
