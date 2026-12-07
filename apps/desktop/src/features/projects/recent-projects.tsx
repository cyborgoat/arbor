import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowUpRight, FolderOpen, Sprout } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { projectList } from "./queries";

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });

export function RecentProjects() {
  return (
    <section className="mt-7" aria-labelledby="recent-title">
      <h2 id="recent-title" className="mb-3 text-lg font-semibold">Recent projects</h2>
      <RecentProjectList />
    </section>
  );
}

export function RecentProjectList({ compact = false, enabled = true, onProjectOpen }: {
  compact?: boolean;
  enabled?: boolean;
  onProjectOpen?: () => void;
}) {
  const projects = useQuery({ ...projectList, enabled });
  const entries = compact || projects.isSuccess ? projects.data : undefined;

  return (
    <>
      {projects.isPending && (
        <p role="status" className={cn("text-sm text-muted-foreground", compact && "px-1")}>Loading projects…</p>
      )}
      {projects.isError && (
        <div className={compact ? "px-1" : "flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border p-4"}>
          <p role="alert" className="text-sm text-destructive">{projects.error.message}</p>
          <Button
            size={compact ? "compact" : undefined}
            variant={compact ? "ghost" : "outline"}
            className={compact ? "mt-2" : undefined}
            disabled={projects.isFetching}
            onClick={() => void projects.refetch()}
          >
            Try again
          </Button>
        </div>
      )}
      {entries && (
        entries.length === 0 ? (
          <div className={cn(
            "text-sm text-muted-foreground",
            compact ? "px-1" : "flex items-center gap-3 rounded-xl border border-dashed border-input px-4 py-5",
          )}>
            {!compact && <FolderOpen size={19} aria-hidden="true" />}
            <p>Your projects will appear here.</p>
          </div>
        ) : (
          <ul className={compact ? "space-y-1" : "overflow-hidden rounded-xl border border-border bg-card"}>
            {entries.map((project) => (
              <li key={project.id} className={compact ? undefined : "border-b border-border last:border-b-0"}>
                <Link
                  to="/projects/$projectId"
                  params={{ projectId: project.id }}
                  title={compact ? project.title : undefined}
                  onClick={onProjectOpen}
                  className={compact
                    ? "block rounded-md px-2 py-1.5 text-sm hover:bg-muted aria-[current=page]:bg-accent aria-[current=page]:font-semibold"
                    : "flex items-center gap-3 px-4 py-3.5 transition-colors hover:bg-muted focus-visible:outline-offset-[-3px]"}
                >
                  {!compact && (
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-accent text-primary">
                      <Sprout size={18} aria-hidden="true" />
                    </span>
                  )}
                  <span className={compact ? "block truncate" : "min-w-0 flex-1"}>
                    <span className={compact ? undefined : "block font-semibold wrap-anywhere"}>{project.title}</span>
                    {!compact && (
                      <time dateTime={project.updatedAt} className="block text-sm text-muted-foreground">
                        {dateFormat.format(new Date(project.updatedAt))}
                      </time>
                    )}
                  </span>
                  {project.setupPending && (
                    <span className={cn("font-medium text-primary", compact ? "block text-xs" : "text-sm")}>Continue setup</span>
                  )}
                  {!compact && <ArrowUpRight size={16} className="shrink-0 text-muted-foreground" aria-hidden="true" />}
                </Link>
              </li>
            ))}
          </ul>
        )
      )}
    </>
  );
}
