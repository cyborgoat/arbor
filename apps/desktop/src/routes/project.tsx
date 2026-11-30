import { getRouteApi } from "@tanstack/react-router";
import { GraphWorkspace } from "@/features/graph/graph-workspace";

const route = getRouteApi("/projects/$projectId");

export function ProjectPage() {
  const { projectId } = route.useParams();

  return <GraphWorkspace key={projectId} projectId={projectId} />;
}
