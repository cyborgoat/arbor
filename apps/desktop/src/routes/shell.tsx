import { Outlet, useMatch } from "@tanstack/react-router";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { AppSidebar } from "@/features/projects/project-sidebar";
import { cn } from "@/lib/utils";

export function Shell() {
  const workspace = useMatch({ from: "/projects/$projectId", shouldThrow: false });
  const material = useMatch({
    from: "/projects/$projectId/nodes/$nodeId/materials/$materialId",
    shouldThrow: false,
  });
  const isProjects = Boolean(useMatch({ from: "/projects", shouldThrow: false }));
  const isSettings = Boolean(useMatch({ from: "/settings", shouldThrow: false }));
  const isSetup = Boolean(useMatch({ from: "/projects/$projectId/setup", shouldThrow: false }));

  const pageLabel = isSettings
    ? "Settings"
    : isProjects
      ? "Projects"
      : isSetup
        ? "Project setup"
        : "New project";

  const hideChrome = Boolean(workspace || material);
  // Setup uses nested ScrollPanels; keep the shell from owning the page scroll.
  const nestScroll = isSetup;

  return (
    <SidebarProvider>
      <AppSidebar />
      <SidebarInset>
        {!hideChrome && (
          <header className="flex h-13 shrink-0 items-center gap-2.5 border-b border-border/75 bg-card/75 px-3 backdrop-blur-md sm:px-4">
            <span className="truncate text-sm font-medium text-muted-foreground">{pageLabel}</span>
          </header>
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
