import { useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { projectList } from "@/features/projects/queries";
import type { Project } from "@/lib/projects.gen";
import { WorkspaceNavigation } from "./graph-toolbar";

export function ProjectSidebar({ project, open, onClose }: { project: Project; open: boolean; onClose: () => void }) {
  const recent = useQuery({ ...projectList, enabled: open });
  const sidebar = useRef<HTMLElement>(null);

  useEffect(() => {
    if (open) sidebar.current?.focus({ preventScroll: true });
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
        <h2 className="text-sm font-semibold">Projects</h2>
        <Button size="icon" variant="ghost" title="Close projects sidebar" aria-label="Close projects sidebar" onClick={onClose}>
          <X size={16} aria-hidden="true" />
        </Button>
      </div>
      {project.goal && (
        <div className="border-b border-border px-1 pt-2 pb-3">
          <h3 className="text-xs font-semibold">Learning goal</h3>
          <p className="mt-1 whitespace-pre-wrap wrap-anywhere text-sm text-muted-foreground">{project.goal}</p>
        </div>
      )}
      <nav aria-label="Recent projects" className="mt-3">
        <h3 className="mb-1 px-1 text-xs font-semibold text-muted-foreground">Recent projects</h3>
        {recent.isPending && <p role="status" className="text-sm text-muted-foreground">Loading projects…</p>}
        {recent.isError && (
          <>
            <p role="alert" className="text-sm text-destructive">{recent.error.message}</p>
            <Button size="compact" variant="ghost" onClick={() => void recent.refetch()} className="mt-2">Try again</Button>
          </>
        )}
        <ul className="space-y-1">
          {recent.data?.map((entry) => (
            <li key={entry.id}>
              <Link
                to="/projects/$projectId"
                params={{ projectId: entry.id }}
                className="block rounded-md px-2 py-1.5 text-sm wrap-anywhere hover:bg-muted aria-[current=page]:bg-accent aria-[current=page]:font-semibold"
              >
                {entry.title}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <div className="mt-3 border-t border-border pt-2"><WorkspaceNavigation /></div>
      </aside>
    </>
  );
}
