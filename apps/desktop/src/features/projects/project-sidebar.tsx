import { useQuery } from "@tanstack/react-query";
import { Link, useMatch } from "@tanstack/react-router";
import { HardDrive, Plus, RotateCw, Settings, Sprout } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSkeleton,
  SidebarRail,
  SidebarSeparator,
  useSidebar,
} from "@/components/ui/sidebar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { projectDetails, projectList } from "./queries";

export function AppSidebar() {
  const { isMobile, setOpenMobile, state } = useSidebar();
  const isHome = Boolean(useMatch({ from: "/", shouldThrow: false }));
  const isSettings = Boolean(useMatch({ from: "/settings", shouldThrow: false }));
  const workspaceMatch = useMatch({ from: "/projects/$projectId", shouldThrow: false });
  const setupMatch = useMatch({ from: "/projects/$projectId/setup", shouldThrow: false });
  const activeProjectId = workspaceMatch?.params.projectId ?? setupMatch?.params.projectId ?? null;

  const projects = useQuery(projectList);
  const activeProject = useQuery({
    ...projectDetails(activeProjectId ?? ""),
    enabled: Boolean(activeProjectId),
  });

  function closeMobile() {
    if (isMobile) setOpenMobile(false);
  }

  return (
    <Sidebar variant="inset" collapsible="icon">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton asChild size="lg" tooltip="Arbor home" className="hover:bg-sidebar-accent/70">
              <Link to="/" onClick={closeMobile} aria-label="Arbor home">
                <img src="/arbor-icon.svg" alt="" width={28} height={28} className="size-7 shrink-0" />
                <div className="grid flex-1 text-left leading-tight group-data-[collapsible=icon]:hidden">
                  <span className="truncate font-sans text-base font-semibold tracking-tight text-foreground">Arbor</span>
                  <span className="truncate text-[11px] font-medium text-muted-foreground">Learning map</span>
                </div>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
          <SidebarMenuItem className="mt-1">
            <SidebarMenuButton
              asChild
              variant="outline"
              isActive={isHome}
              tooltip="New project"
              className="font-medium text-primary data-[active=true]:border-primary/30 data-[active=true]:bg-accent/90 data-[active=true]:text-primary"
            >
              <Link to="/" onClick={closeMobile}>
                <Plus className="size-4" aria-hidden="true" />
                <span>New project</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent>
        {activeProject.data?.goal && (
          <SidebarGroup className="group-data-[collapsible=icon]:hidden">
            <SidebarGroupLabel>Learning goal</SidebarGroupLabel>
            <SidebarGroupContent>
              <p className="rounded-xl border border-sidebar-border/80 bg-card/65 px-3 py-2.5 text-xs leading-relaxed whitespace-pre-wrap wrap-anywhere text-muted-foreground">
                {activeProject.data.goal}
              </p>
            </SidebarGroupContent>
          </SidebarGroup>
        )}

        <SidebarGroup className="min-h-0 flex-1">
          <SidebarGroupLabel>Recent projects</SidebarGroupLabel>
          <SidebarGroupContent>
            {projects.isPending && (
              <SidebarMenu aria-label="Loading projects">
                <SidebarMenuSkeleton />
                <SidebarMenuSkeleton />
                <SidebarMenuSkeleton />
              </SidebarMenu>
            )}
            {projects.isError && (
              <div className="space-y-2 px-2 py-1 group-data-[collapsible=icon]:hidden">
                <p role="alert" className="text-xs text-destructive">{projects.error.message}</p>
                <Button
                  size="compact"
                  variant="outline"
                  disabled={projects.isFetching}
                  onClick={() => void projects.refetch()}
                >
                  <RotateCw className="size-3.5" aria-hidden="true" /> Try again
                </Button>
              </div>
            )}
            {projects.isSuccess && projects.data.length === 0 && (
              <p className="px-2 py-1.5 text-xs text-muted-foreground group-data-[collapsible=icon]:hidden">
                Your projects will appear here.
              </p>
            )}
            {projects.isSuccess && projects.data.length > 0 && (
              <SidebarMenu aria-label="Recent projects">
                {projects.data.map((project) => {
                  const isActive = activeProjectId === project.id;
                  return (
                    <SidebarMenuItem key={project.id}>
                      <SidebarMenuButton
                        asChild
                        isActive={isActive}
                        tooltip={project.setupPending ? `${project.title} · Continue setup` : project.title}
                      >
                        <Link
                          to="/projects/$projectId"
                          params={{ projectId: project.id }}
                          onClick={closeMobile}
                          title={project.title}
                        >
                          <Sprout
                            className={isActive ? "size-4 text-primary" : "size-4 text-muted-foreground"}
                            aria-hidden="true"
                          />
                          <span className="min-w-0 flex-1 truncate">{project.title}</span>
                          {project.setupPending && (
                            <span
                              className="size-2 shrink-0 rounded-full bg-primary group-data-[collapsible=icon]:hidden"
                              title="Continue setup"
                              aria-label="Continue setup"
                            />
                          )}
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            )}
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter>
        <Tooltip>
          <TooltipTrigger asChild>
            <div
              className="flex h-8 items-center gap-2.5 rounded-lg px-2.5 text-xs font-medium text-muted-foreground select-none group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0"
              aria-label="Stored on this device"
            >
              <HardDrive className="size-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate group-data-[collapsible=icon]:hidden">Stored on this device</span>
            </div>
          </TooltipTrigger>
          <TooltipContent side="right" hidden={state !== "collapsed" || isMobile}>
            Stored on this device
          </TooltipContent>
        </Tooltip>
        <SidebarSeparator />
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton asChild isActive={isSettings} tooltip="Settings">
              <Link to="/settings" onClick={closeMobile}>
                <Settings className="size-4" aria-hidden="true" />
                <span>Settings</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}

export function ProjectNavigation() {
  return (
    <nav aria-label="Arbor" className="flex items-center gap-2">
      <Button asChild variant="outline" size="compact">
        <Link to="/">All projects</Link>
      </Button>
      <Button asChild variant="ghost" size="compact">
        <Link to="/settings">Settings</Link>
      </Button>
    </nav>
  );
}
