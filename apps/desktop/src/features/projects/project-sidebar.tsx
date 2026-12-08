import { useState } from "react";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { useQuery } from "@tanstack/react-query";
import { Link, useMatch, useNavigate } from "@tanstack/react-router";
import {
  ArrowUpRight,
  FolderKanban,
  MoreVertical,
  PanelLeft,
  Pencil,
  Pin,
  PinOff,
  Plus,
  RotateCw,
  Settings,
  Sprout,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { ActionMenuItem, ActionMenuSeparator } from "@/components/ui/action-menu";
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
  SidebarMenuAction,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSkeleton,
  SidebarRail,
  SidebarSeparator,
  useSidebar,
} from "@/components/ui/sidebar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { ProjectSummary } from "@/lib/projects.gen";
import { DeleteProjectDialog, EditProjectDialog } from "./project-dialogs";
import { projectDetails, projectList, useSetProjectPinned } from "./queries";

export function AppSidebar() {
  const navigate = useNavigate();
  const { isMobile, setOpenMobile, state, toggleSidebar } = useSidebar();
  const isHome = Boolean(useMatch({ from: "/", shouldThrow: false }));
  const isProjectsPage = Boolean(useMatch({ from: "/projects", shouldThrow: false }));
  const isSettings = Boolean(useMatch({ from: "/settings", shouldThrow: false }));
  const workspaceMatch = useMatch({ from: "/projects/$projectId", shouldThrow: false });
  const setupMatch = useMatch({ from: "/projects/$projectId/setup", shouldThrow: false });
  const materialMatch = useMatch({
    from: "/projects/$projectId/nodes/$nodeId/materials/$materialId",
    shouldThrow: false,
  });
  const activeProjectId =
    workspaceMatch?.params.projectId
    ?? setupMatch?.params.projectId
    ?? materialMatch?.params.projectId
    ?? null;

  const projects = useQuery(projectList);
  const activeProject = useQuery({
    ...projectDetails(activeProjectId ?? ""),
    enabled: Boolean(activeProjectId),
  });
  const togglePin = useSetProjectPinned();

  const [editingProject, setEditingProject] = useState<ProjectSummary | null>(null);
  const [deletingProject, setDeletingProject] = useState<ProjectSummary | null>(null);

  function closeMobile() {
    if (isMobile) setOpenMobile(false);
  }

  function handleTogglePin(project: ProjectSummary) {
    const next = !project.pinned;
    togglePin.mutate(
      { id: project.id, pinned: next },
      {
        onSuccess: () => toast.success(next ? `Pinned “${project.title}”.` : `Unpinned “${project.title}”.`),
        onError: (error) => toast.error(error.message),
      },
    );
  }

  return (
    <>
      <Sidebar variant="inset" collapsible="icon">
        <SidebarHeader>
          <SidebarMenu>
            <SidebarMenuItem>
              <div className="flex h-9 items-center gap-1 group-data-[collapsible=icon]:justify-center">
                <Link
                  to="/"
                  onClick={closeMobile}
                  aria-label="Arbor home"
                  className="flex h-9 min-w-0 flex-1 items-center gap-2.5 rounded-lg px-2.5 outline-none hover:bg-sidebar-accent/70 focus-visible:ring-2 focus-visible:ring-sidebar-ring/30 group-data-[collapsible=icon]:hidden"
                >
                  <img src="/arbor-icon.svg" alt="" width={24} height={24} className="size-6 shrink-0" />
                  <span className="truncate font-sans text-base font-semibold tracking-tight text-foreground">Arbor</span>
                </Link>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label="Collapse sidebar"
                      className="size-8 shrink-0 text-muted-foreground hover:text-foreground group-data-[collapsible=icon]:hidden"
                      onClick={toggleSidebar}
                    >
                      <PanelLeft className="size-4" aria-hidden="true" />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent side="bottom">Collapse sidebar (⌘B)</TooltipContent>
                </Tooltip>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      aria-label="Expand sidebar"
                      onClick={toggleSidebar}
                      className="group/logo relative hidden size-9 items-center justify-center rounded-lg outline-none hover:bg-sidebar-accent focus-visible:ring-2 focus-visible:ring-sidebar-ring/30 group-data-[collapsible=icon]:flex"
                    >
                      <img
                        src="/arbor-icon.svg"
                        alt=""
                        width={24}
                        height={24}
                        className="size-6 transition-opacity group-hover/logo:opacity-0 group-focus-visible/logo:opacity-0"
                      />
                      <PanelLeft
                        className="absolute size-4 text-foreground opacity-0 transition-opacity group-hover/logo:opacity-100 group-focus-visible/logo:opacity-100"
                        aria-hidden="true"
                      />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent side="right" hidden={state !== "collapsed" || isMobile}>
                    Expand sidebar (⌘B)
                  </TooltipContent>
                </Tooltip>
              </div>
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

            <SidebarMenuItem>
              <SidebarMenuButton asChild isActive={isProjectsPage} tooltip="Projects">
                <Link to="/projects" onClick={closeMobile}>
                  <FolderKanban className="size-4" aria-hidden="true" />
                  <span>Projects</span>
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

          {/* Hidden completely when sidebar is collapsed */}
          <SidebarGroup className="min-h-0 flex-1 group-data-[collapsible=icon]:hidden">
            <div className="flex items-center justify-between pr-1">
              <SidebarGroupLabel>Recent projects</SidebarGroupLabel>
              {projects.data && projects.data.length > 0 && (
                <Link
                  to="/projects"
                  onClick={closeMobile}
                  className="rounded px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground transition-colors hover:text-primary"
                >
                  Manage
                </Link>
              )}
            </div>
            <SidebarGroupContent>
              {projects.isPending && (
                <SidebarMenu aria-label="Loading projects">
                  <SidebarMenuSkeleton />
                  <SidebarMenuSkeleton />
                  <SidebarMenuSkeleton />
                </SidebarMenu>
              )}
              {projects.isError && (
                <div className="space-y-2 px-2 py-1">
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
                <p className="px-2 py-1.5 text-xs text-muted-foreground">
                  Your projects will appear here.
                </p>
              )}
              {projects.isSuccess && projects.data.length > 0 && (
                <SidebarMenu aria-label="Recent projects">
                  {projects.data.map((project) => {
                    const isActive = activeProjectId === project.id;
                    return (
                      <SidebarMenuItem key={project.id}>
                        <SidebarMenuButton asChild isActive={isActive} className="pr-8">
                          <Link
                            to="/projects/$projectId"
                            params={{ projectId: project.id }}
                            onClick={closeMobile}
                            title={project.title}
                          >
                            {project.pinned ? (
                              <Pin className="size-3.5 text-primary" aria-hidden="true" />
                            ) : (
                              <Sprout
                                className={isActive ? "size-4 text-primary" : "size-4 text-muted-foreground"}
                                aria-hidden="true"
                              />
                            )}
                            <span className="min-w-0 flex-1 truncate">{project.title}</span>
                            {project.setupPending && (
                              <span
                                className="size-2 shrink-0 rounded-full bg-primary"
                                title="Continue setup"
                                aria-label="Continue setup"
                              />
                            )}
                          </Link>
                        </SidebarMenuButton>

                        <DropdownMenu.Root>
                          <DropdownMenu.Trigger asChild>
                            <SidebarMenuAction
                              showOnHover
                              aria-label={`Actions for ${project.title}`}
                              title={`Actions for ${project.title}`}
                            >
                              <MoreVertical aria-hidden="true" />
                            </SidebarMenuAction>
                          </DropdownMenu.Trigger>
                          <DropdownMenu.Portal>
                            <DropdownMenu.Content
                              align="start"
                              side="right"
                              sideOffset={6}
                              collisionPadding={8}
                              className="z-60 min-w-44 overflow-hidden rounded-xl border border-border/85 bg-popover/98 p-1.5 text-popover-foreground shadow-lg backdrop-blur-md duration-150 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95"
                            >
                              <ActionMenuItem
                                onSelect={() => {
                                  closeMobile();
                                  void navigate({ to: "/projects/$projectId", params: { projectId: project.id } });
                                }}
                              >
                                <ArrowUpRight className="size-4 text-muted-foreground" aria-hidden="true" />
                                {project.setupPending ? "Continue setup" : "Open project"}
                              </ActionMenuItem>
                              <ActionMenuItem onSelect={() => handleTogglePin(project)}>
                                {project.pinned ? (
                                  <>
                                    <PinOff className="size-4 text-muted-foreground" aria-hidden="true" /> Unpin
                                  </>
                                ) : (
                                  <>
                                    <Pin className="size-4 text-muted-foreground" aria-hidden="true" /> Pin to top
                                  </>
                                )}
                              </ActionMenuItem>
                              <ActionMenuItem onSelect={() => setEditingProject(project)}>
                                <Pencil className="size-4 text-muted-foreground" aria-hidden="true" /> Rename & edit
                              </ActionMenuItem>
                              <ActionMenuSeparator />
                              <ActionMenuItem
                                className="text-destructive data-highlighted:bg-destructive/10 data-highlighted:text-destructive"
                                onSelect={() => setDeletingProject(project)}
                              >
                                <Trash2 className="size-4" aria-hidden="true" /> Delete project
                              </ActionMenuItem>
                            </DropdownMenu.Content>
                          </DropdownMenu.Portal>
                        </DropdownMenu.Root>
                      </SidebarMenuItem>
                    );
                  })}
                </SidebarMenu>
              )}
            </SidebarGroupContent>
          </SidebarGroup>
        </SidebarContent>

        <SidebarFooter>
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

      <EditProjectDialog project={editingProject} onClose={() => setEditingProject(null)} />
      <DeleteProjectDialog
        project={deletingProject}
        onClose={() => setDeletingProject(null)}
        onDeleted={(deletedId) => {
          if (activeProjectId === deletedId) {
            void navigate({ to: "/projects" });
          }
        }}
      />
    </>
  );
}

export function ProjectNavigation() {
  return (
    <nav aria-label="Arbor" className="flex items-center gap-2">
      <Button asChild variant="outline" size="compact">
        <Link to="/projects">All projects</Link>
      </Button>
      <Button asChild variant="ghost" size="compact">
        <Link to="/settings">Settings</Link>
      </Button>
    </nav>
  );
}
