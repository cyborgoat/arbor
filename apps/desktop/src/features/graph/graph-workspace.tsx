import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { graphQuery } from "./queries";
import { GraphCanvas } from "./graph-canvas";
import { GraphToolbar } from "./graph-toolbar";
import { NodePanel } from "./node-panel";
import { NodeListDialog } from "./node-list-dialog";

interface GraphWorkspaceProps {
  projectId: string;
}

export function GraphWorkspace({ projectId }: GraphWorkspaceProps) {
  const graph = useQuery(graphQuery(projectId));
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [showNodeList, setShowNodeList] = useState(false);

  if (graph.isPending) {
    return (
      <div className="flex h-screen items-center justify-center">
        <p role="status" className="text-muted-foreground">
          Loading graph…
        </p>
      </div>
    );
  }

  if (graph.isError) {
    return (
      <div className="flex h-screen items-center justify-center">
        <div className="text-center">
          <p role="alert" className="text-destructive">
            Failed to load graph: {graph.error.message}
          </p>
        </div>
      </div>
    );
  }

  const selectedNode = graph.data.nodes.find((n) => n.id === selectedNodeId);

  return (
    <div className="flex h-screen flex-col">
      <GraphToolbar
        projectId={projectId}
        onShowNodeList={() => setShowNodeList(true)}
      />
      <div className="flex flex-1 overflow-hidden">
        <div className={selectedNode ? "flex-1" : "w-full"}>
          <GraphCanvas
            projectId={projectId}
            graph={graph.data}
            selectedNodeId={selectedNodeId}
            onNodeSelect={setSelectedNodeId}
          />
        </div>
        {selectedNode && (
          <div className="w-96">
            <NodePanel
              key={selectedNode.id}
              projectId={projectId}
              node={selectedNode}
              onClose={() => setSelectedNodeId(null)}
            />
          </div>
        )}
      </div>
      {showNodeList && (
        <NodeListDialog
          nodes={graph.data.nodes}
          selectedNodeId={selectedNodeId}
          onSelectNode={setSelectedNodeId}
          onClose={() => setShowNodeList(false)}
        />
      )}
    </div>
  );
}
