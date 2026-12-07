import { CreateProjectForm } from "@/features/projects/create-project-form";
import { RecentProjects } from "@/features/projects/recent-projects";

export function Home() {
  return (
    <main className="mx-auto w-full max-w-[45rem] px-5 pt-8 pb-12 sm:px-8 sm:pt-10">
      <div className="mb-7">
        <h1 className="max-w-[12em] font-display text-[clamp(3rem,7vw,4.25rem)] leading-[0.98] tracking-tight text-primary">
          What do you want to understand?
        </h1>
        <p className="mt-4 text-base text-muted-foreground sm:text-lg">
          Start a learning project with a concept or a question.
        </p>
      </div>
      <CreateProjectForm />
      <div className="group-data-[projects-open=true]/page:hidden">
        <RecentProjects />
      </div>
    </main>
  );
}
