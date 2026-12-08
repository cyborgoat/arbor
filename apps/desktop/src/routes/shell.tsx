import { Outlet, useMatch, useRouterState } from "@tanstack/react-router";
import { PageChrome } from "@/components/ui/breadcrumbs";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { shellBreadcrumbs } from "@/features/navigation/crumbs";
import { AppSidebar } from "@/features/projects/project-sidebar";
import { cn } from "@/lib/utils";

export function Shell() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const workspace = useMatch({ from: "/projects/$projectId", shouldThrow: false });
  const material = useMatch({
    from: "/projects/$projectId/nodes/$nodeId/materials/$materialId",
    shouldThrow: false,
  });
  const isHome = pathname === "/";
  const isProjects = Boolean(useMatch({ from: "/projects", shouldThrow: false })) && pathname === "/projects";
  const isSettings = Boolean(useMatch({ from: "/settings", shouldThrow: false }));
  const isSetup = Boolean(useMatch({ from: "/projects/$projectId/setup", shouldThrow: false }));

  // Workspace, setup, and materials own their chrome (toolbar / PageChrome).
  const hideChrome = Boolean(workspace || material || isSetup);
  const nestScroll = isSetup;

  return (
    <SidebarProvider>
      <AppSidebar />
      <SidebarInset>
        {!hideChrome && (
          <PageChrome
            breadcrumbs={shellBreadcrumbs({ isHome, isProjects, isSettings })}
            className="h-13 items-center px-3 py-0 sm:px-4"
          />
        )}
        <div
          className={cn(
            "flex min-h-0 min-w-0 flex-1 flex-col",
            nestScroll ? "overflow-hidden" : "overflow-auto",
          )}
        >
          <Outlet />
        </div>
      </SidebarInset>
    </SidebarProvider>
  );
}
