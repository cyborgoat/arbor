import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { projectList } from "@/features/projects/queries";
import type { Project } from "@/lib/projects.gen";

export function ProjectSidebar({ project, open }: { project: Project; open: boolean }) {
  const recent = useQuery({ ...projectList, enabled: open });

  return (
    <aside
      id="project-sidebar"
      aria-label="Project sidebar"
      hidden={!open}
      className="absolute inset-y-0 left-0 z-10 w-56 shrink-0 overflow-y-auto border-r border-border bg-card p-4 shadow-sm lg:relative"
    >
      <h2 className="text-sm font-semibold">Learning goal</h2>
      <p className="mt-2 text-sm whitespace-pre-wrap wrap-anywhere text-muted-foreground">{project.goal ?? "No goal set."}</p>
      <nav aria-label="Recent projects" className="mt-6">
        <h2 className="mb-2 text-sm font-semibold">Recent projects</h2>
        {recent.isPending && <p role="status" className="text-sm text-muted-foreground">Loading projects…</p>}
        {recent.isError && (
          <>
            <p role="alert" className="text-sm text-destructive">{recent.error.message}</p>
            <Button variant="outline" onClick={() => void recent.refetch()} className="mt-2">Try again</Button>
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
      <Link to="/" className="mt-4 inline-block rounded-sm text-sm font-semibold text-primary underline">All projects</Link>
    </aside>
  );
}
