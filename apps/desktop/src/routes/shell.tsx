import { useState, useSyncExternalStore } from "react";
import { Link, Outlet, useMatch } from "@tanstack/react-router";
import { HardDrive, PanelLeft, Settings } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ProjectSidebar } from "@/features/projects/project-sidebar";

const dockedSidebar = "(min-width: 64rem)";

function subscribeToSidebarLayout(listener: () => void) {
  const media = window.matchMedia(dockedSidebar);
  media.addEventListener("change", listener);
  return () => media.removeEventListener("change", listener);
}

function isSidebarDocked() {
  return window.matchMedia(dockedSidebar).matches;
}

export function Shell() {
  const workspace = useMatch({ from: "/projects/$projectId", shouldThrow: false });
  const isHome = Boolean(useMatch({ from: "/", shouldThrow: false }));
  const docked = useSyncExternalStore(subscribeToSidebarLayout, isSidebarDocked);
  const [sidebarPreference, setSidebarPreference] = useState<boolean | null>(null);
  const projectsOpen = isHome && (sidebarPreference ?? docked);

  function closeProjects() {
    setSidebarPreference(false);
    document.getElementById("project-sidebar-toggle")?.focus();
  }

  return (
    <div
      className="flex h-dvh flex-col"
      onKeyDown={(event) => {
        if (projectsOpen && event.key === "Escape" && !event.defaultPrevented) {
          event.preventDefault();
          closeProjects();
        }
      }}
    >
      {!workspace && (
        <header className="shrink-0 border-b border-border bg-card">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-6 py-3.5 sm:px-9">
            <div className="flex items-center gap-2">
              {isHome && (
                <Button
                  id="project-sidebar-toggle"
                  variant="ghost"
                  size="icon"
                  aria-label="Projects sidebar"
                  title="Projects sidebar"
                  aria-expanded={projectsOpen}
                  aria-controls="project-sidebar"
                  onClick={() => setSidebarPreference(!projectsOpen)}
                >
                  <PanelLeft size={17} aria-hidden="true" />
                </Button>
              )}
              <Link to="/" aria-label="Arbor home" className="inline-flex items-center gap-2 rounded-sm">
                <img src="/arbor-icon.svg" alt="" width={36} height={36} className="shrink-0" />
                <span className="font-sans text-[1.375rem] leading-none font-semibold tracking-tight">Arbor</span>
              </Link>
            </div>
            <div className="flex items-center gap-4 sm:gap-6">
              <span className="hidden items-center gap-2 text-sm font-medium text-muted-foreground sm:inline-flex">
                <HardDrive size={15} aria-hidden="true" />
                Stored on this device
              </span>
              <Link
                to="/settings"
                className="inline-flex items-center gap-1.5 rounded-sm text-sm font-medium text-muted-foreground hover:text-primary [&[aria-current=page]]:text-primary"
              >
                <Settings size={16} aria-hidden="true" />
                Settings
              </Link>
            </div>
          </div>
        </header>
      )}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {isHome && (
          <ProjectSidebar
            open={projectsOpen}
            onClose={closeProjects}
            onProjectOpen={() => {
              if (!docked) setSidebarPreference(null);
            }}
          />
        )}
        <div data-projects-open={projectsOpen} className="group/page flex min-h-0 min-w-0 flex-1 flex-col overflow-auto">
          <Outlet />
        </div>
      </div>
    </div>
  );
}
