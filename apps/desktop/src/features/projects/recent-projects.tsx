import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowUpRight, FolderOpen, Pin, Sprout } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { projectList } from "./queries";

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });

export function RecentProjects() {
  return (
    <section className="mt-8" aria-labelledby="recent-title">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 id="recent-title" className="text-sm font-semibold tracking-wide text-muted-foreground uppercase">
          Recent projects
        </h2>
        <Link
          to="/projects"
          className="rounded text-xs font-medium text-muted-foreground transition-colors hover:text-primary"
        >
          Manage projects
        </Link>
      </div>
      <RecentProjectList />
    </section>
  );
}

export function RecentProjectList({ enabled = true, onProjectOpen }: {
  enabled?: boolean;
  onProjectOpen?: () => void;
}) {
  const projects = useQuery({ ...projectList, enabled });

  return (
    <>
      {projects.isPending && (
        <div role="status" aria-label="Loading projects" className="space-y-2 rounded-2xl border border-border/80 bg-card p-3">
          <Skeleton className="h-12 w-full rounded-xl" />
          <Skeleton className="h-12 w-full rounded-xl" />
        </div>
      )}
      {projects.isError && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card p-4">
          <p role="alert" className="text-sm text-destructive">{projects.error.message}</p>
          <Button
            variant="outline"
            size="compact"
            disabled={projects.isFetching}
            onClick={() => void projects.refetch()}
          >
            Try again
          </Button>
        </div>
      )}
      {projects.isSuccess && (
        projects.data.length === 0 ? (
          <div className="flex items-center gap-3 rounded-2xl border border-dashed border-input/90 bg-card/60 px-4 py-5 text-sm text-muted-foreground">
            <FolderOpen className="size-4 shrink-0" aria-hidden="true" />
            <p>Your projects will appear here.</p>
          </div>
        ) : (
          <ul className="overflow-hidden rounded-2xl border border-border/85 bg-card shadow-xs">
            {projects.data.map((project) => (
              <li key={project.id} className="border-b border-border/75 last:border-b-0">
                <Link
                  to="/projects/$projectId"
                  params={{ projectId: project.id }}
                  onClick={onProjectOpen}
                  className="group flex items-center gap-3 px-4 py-3.5 transition-colors duration-150 hover:bg-muted/65 focus-visible:outline-offset-[-3px]"
                >
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-accent text-primary transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
                    {project.pinned ? (
                      <Pin className="size-4" aria-hidden="true" />
                    ) : (
                      <Sprout className="size-4" aria-hidden="true" />
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold wrap-anywhere text-foreground">{project.title}</span>
                    <time dateTime={project.updatedAt} className="block text-xs text-muted-foreground">
                      {dateFormat.format(new Date(project.updatedAt))}
                    </time>
                  </span>
                  {project.setupPending && (
                    <Badge variant="secondary">Continue setup</Badge>
                  )}
                  <ArrowUpRight
                    className="size-4 shrink-0 text-muted-foreground transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-foreground"
                    aria-hidden="true"
                  />
                </Link>
              </li>
            ))}
          </ul>
        )
      )}
    </>
  );
}
