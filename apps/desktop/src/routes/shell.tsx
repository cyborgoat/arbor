import { Outlet, useMatch } from "@tanstack/react-router";
import { PageChrome } from "@/components/ui/breadcrumbs";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { GraphViewProvider } from "@/features/graph/graph-view";
import { ArborHome, projectsCrumb } from "@/features/navigation/crumbs";
import { ProjectFolderSync } from "@/features/settings/project-folder";
import { ProjectSidebar } from "@/features/projects/project-sidebar";

export function Shell() {
  return (
    <>
      <ProjectFolderSync />
      <Layout />
    </>
  );
}

function Layout() {
  const workspace = useMatch({ from: "/projects/$projectId", shouldThrow: false });
  const material = useMatch({
    from: "/projects/$projectId/nodes/$nodeId/materials/$materialId",
    shouldThrow: false,
  });
  const settings = useMatch({ from: "/settings", shouldThrow: false });
  const projectId = workspace?.params.projectId ?? material?.params.projectId;

  if (!projectId) {
    return (
      <div className="flex h-dvh flex-col overflow-auto">
        {settings && (
          <PageChrome
            leading={<ArborHome />}
            breadcrumbs={[projectsCrumb(), { label: "Settings" }]}
          />
        )}
        <Outlet />
      </div>
    );
  }

  return (
    <SidebarProvider key={projectId}>
      <ProjectSidebar projectId={projectId} active={material?.params} />
      <SidebarInset>
        <GraphViewProvider>
          <Outlet />
        </GraphViewProvider>
      </SidebarInset>
    </SidebarProvider>
  );
}
