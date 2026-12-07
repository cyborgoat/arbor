import { useSidebar } from "@/components/ui/sidebar";
import { CreateProjectForm } from "@/features/projects/create-project-form";
import { RecentProjects } from "@/features/projects/recent-projects";

export function Home() {
  const { state, isMobile } = useSidebar();
  const showInlineRecent = isMobile || state === "collapsed";

  return (
    <main className="page-enter mx-auto w-full max-w-[44rem] px-5 pt-8 pb-14 sm:px-8 sm:pt-12">
      <div className="mb-8">
        <h1 className="max-w-[12em] font-display text-[clamp(2.85rem,6.5vw,4.15rem)] leading-[0.98] tracking-tight text-primary">
          What do you want to understand?
        </h1>
        <p className="mt-3.5 text-base leading-relaxed text-muted-foreground sm:text-lg">
          Start a learning project with a concept or a question.
        </p>
      </div>
      <CreateProjectForm />
      {showInlineRecent && <RecentProjects />}
    </main>
  );
}
