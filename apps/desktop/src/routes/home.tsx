import { useSidebar } from "@/components/ui/sidebar";
import { CreateProjectForm } from "@/features/projects/create-project-form";
import { RecentProjects } from "@/features/projects/recent-projects";

export function Home() {
  const { state, isMobile } = useSidebar();
  const showInlineRecent = isMobile || state === "collapsed";

  return (
    <main className="page-enter mx-auto w-full max-w-[44rem] px-5 pt-8 pb-14 sm:px-8 sm:pt-12">
      <div className="mb-7">
        <h1 className="arbor-heading-hero max-w-[16em] text-primary">
          What do you want to understand?
        </h1>
        <p className="mt-2.5 text-[15px] leading-relaxed text-muted-foreground">
          Start a learning project with a concept or a question.
        </p>
      </div>
      <CreateProjectForm />
      {showInlineRecent && <RecentProjects />}
    </main>
  );
}
