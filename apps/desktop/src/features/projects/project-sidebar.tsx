import { useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { projectList } from "./queries";

interface ProjectSidebarProps {
  goal?: string | null;
  open: boolean;
  showNavigation?: boolean;
  onClose: () => void;
  onProjectOpen?: () => void;
}

export function ProjectNavigation() {
  return (
    <nav aria-label="Arbor" className="flex items-center gap-3 text-sm text-muted-foreground">
      <Link to="/" className="rounded px-1 py-1 hover:text-primary">All projects</Link>
      <Link to="/settings" className="rounded px-1 py-1 hover:text-primary">Settings</Link>
    </nav>
  );
}

export function ProjectSidebar({ goal, open, showNavigation, onClose, onProjectOpen }: ProjectSidebarProps) {
  const recent = useQuery({ ...projectList, enabled: open });
  const sidebar = useRef<HTMLElement>(null);
  const wasOpen = useRef(open);

  useEffect(() => {
    if (open && !wasOpen.current) sidebar.current?.focus({ preventScroll: true });
    wasOpen.current = open;
  }, [open]);

  return (
    <>
      {open && (
        <button
          type="button"
          tabIndex={-1}
          aria-label="Dismiss projects sidebar"
          className="absolute inset-0 z-10 bg-black/20 lg:hidden"
          onClick={onClose}
        />
      )}
      <aside
        ref={sidebar}
        id="project-sidebar"
        aria-label="Project sidebar"
        tabIndex={-1}
        hidden={!open}
        className="absolute inset-y-0 left-0 z-20 w-56 shrink-0 overflow-y-auto border-r border-border bg-card p-3 shadow-sm lg:relative lg:shadow-none"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">Recent projects</h2>
          <Button size="icon" variant="ghost" title="Close projects sidebar" aria-label="Close projects sidebar" onClick={onClose}>
            <X size={16} aria-hidden="true" />
          </Button>
        </div>
        {goal && (
          <div className="border-b border-border px-1 pt-2 pb-3">
            <h3 className="text-xs font-semibold">Learning goal</h3>
            <p className="mt-1 whitespace-pre-wrap wrap-anywhere text-sm text-muted-foreground">{goal}</p>
          </div>
        )}
        <nav aria-label="Recent projects" className="mt-2">
          {recent.isPending && <p role="status" className="px-1 text-sm text-muted-foreground">Loading projects…</p>}
          {recent.isError && (
            <>
              <p role="alert" className="px-1 text-sm text-destructive">{recent.error.message}</p>
              <Button size="compact" variant="ghost" disabled={recent.isFetching} onClick={() => void recent.refetch()} className="mt-2">
                Try again
              </Button>
            </>
          )}
          {recent.data?.length === 0 && <p className="px-1 text-sm text-muted-foreground">Your projects will appear here.</p>}
          {recent.data && recent.data.length > 0 && (
            <ul className="space-y-1">
              {recent.data.map((entry) => (
                <li key={entry.id}>
                  <Link
                    to="/projects/$projectId"
                    params={{ projectId: entry.id }}
                    title={entry.title}
                    onClick={onProjectOpen}
                    className="block rounded-md px-2 py-1.5 text-sm hover:bg-muted aria-[current=page]:bg-accent aria-[current=page]:font-semibold"
                  >
                    <span className="block truncate">{entry.title}</span>
                    {entry.setupPending && <span className="block text-xs font-medium text-primary">Continue setup</span>}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </nav>
        {showNavigation && <div className="mt-3 border-t border-border pt-2"><ProjectNavigation /></div>}
      </aside>
    </>
  );
}
