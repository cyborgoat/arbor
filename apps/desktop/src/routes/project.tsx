import { useQuery } from "@tanstack/react-query";
import { getRouteApi, Link } from "@tanstack/react-router";
import { ArrowLeft, Sprout } from "lucide-react";
import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { projectDetails } from "@/features/projects/queries";

const route = getRouteApi("/projects/$projectId");

export function ProjectPage() {
  const { projectId } = route.useParams();
  const project = useQuery(projectDetails(projectId));
  const heading = useRef<HTMLHeadingElement>(null);
  const title = project.data?.title;

  useEffect(() => {
    heading.current?.focus();
  }, [projectId, title]);

  return (
    <main className="mx-auto max-w-[45rem] px-5 pt-10 pb-12 sm:px-8 sm:pt-14">
      <Link to="/" className="mb-8 inline-flex items-center gap-2 rounded-sm text-sm font-semibold text-primary hover:underline">
        <ArrowLeft size={16} aria-hidden="true" />
        All projects
      </Link>
      {project.isPending && <p role="status" className="text-muted-foreground">Opening project…</p>}
      {project.isError && (
        <div className="space-y-3">
          <h1 className="font-display text-4xl">Couldn’t open project</h1>
          <p role="alert" className="text-destructive">{project.error.message}</p>
          <Button variant="outline" disabled={project.isFetching} onClick={() => void project.refetch()}>
            Try again
          </Button>
        </div>
      )}
      {project.data && (
        <>
          <h1 ref={heading} tabIndex={-1} className="font-display text-[clamp(2.75rem,7vw,4.5rem)] leading-none wrap-anywhere">
            {project.data.title}
          </h1>
          {project.data.goal && (
            <section className="mt-6" aria-labelledby="goal-heading">
              <h2 id="goal-heading" className="text-sm font-semibold">Learning goal</h2>
              <p className="mt-1 whitespace-pre-wrap wrap-anywhere text-muted-foreground">{project.data.goal}</p>
            </section>
          )}
          <section className="mt-8 rounded-2xl border border-border bg-card p-5 sm:p-6" aria-labelledby="root-title">
            <div className="flex items-start gap-4">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-accent text-primary">
                <Sprout size={22} aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h2 id="root-title" className="text-sm font-semibold text-primary">Root node</h2>
                <p className="mt-1 text-lg wrap-anywhere">{project.data.root.question}</p>
              </div>
            </div>
          </section>
        </>
      )}
    </main>
  );
}
