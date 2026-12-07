import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowUpRight, FolderOpen, Sprout } from "lucide-react";
import { Button } from "@/components/ui/button";
import { projectList } from "./queries";

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });

export function RecentProjects() {
  const projects = useQuery(projectList);

  return (
    <section className="mt-7" aria-labelledby="recent-title">
      <h2 id="recent-title" className="mb-3 text-lg font-semibold">Recent projects</h2>
      {projects.isPending && <p role="status" className="text-sm text-muted-foreground">Loading projects…</p>}
      {projects.isError && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border p-4">
          <p role="alert" className="text-sm text-destructive">{projects.error.message}</p>
          <Button variant="outline" disabled={projects.isFetching} onClick={() => void projects.refetch()}>
            Try again
          </Button>
        </div>
      )}
      {projects.isSuccess && (
        projects.data.length === 0 ? (
          <div className="flex items-center gap-3 rounded-xl border border-dashed border-input px-4 py-5 text-sm text-muted-foreground">
            <FolderOpen size={19} aria-hidden="true" />
            <p>Your projects will appear here.</p>
          </div>
        ) : (
          <ul className="overflow-hidden rounded-xl border border-border bg-card">
            {projects.data.map((project) => (
              <li key={project.id} className="border-b border-border last:border-b-0">
                <Link
                  to="/projects/$projectId"
                  params={{ projectId: project.id }}
                  className="flex items-center gap-3 px-4 py-3.5 transition-colors hover:bg-muted focus-visible:outline-offset-[-3px]"
                >
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-accent text-primary">
                    <Sprout size={18} aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold wrap-anywhere">{project.title}</span>
                    <time dateTime={project.updatedAt} className="block text-sm text-muted-foreground">
                      {dateFormat.format(new Date(project.updatedAt))}
                    </time>
                  </span>
                  {project.setupPending && <span className="text-sm font-medium text-primary">Continue setup</span>}
                  <ArrowUpRight size={16} className="shrink-0 text-muted-foreground" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        )
      )}
    </section>
  );
}
