import { Navigate, getRouteApi } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { GraphWorkspace } from "@/features/graph/graph-workspace";
import { projectDetails } from "@/features/projects/queries";

const route = getRouteApi("/projects/$projectId");

export function ProjectPage() {
  const { projectId } = route.useParams();
  const project = useQuery(projectDetails(projectId));

  if (project.isPending) {
    return <p role="status" className="p-6 text-muted-foreground">Opening project…</p>;
  }
  if (project.data?.setupPending) {
    return <Navigate to="/projects/$projectId/setup" params={{ projectId }} replace />;
  }

  return <GraphWorkspace key={projectId} projectId={projectId} />;
}
