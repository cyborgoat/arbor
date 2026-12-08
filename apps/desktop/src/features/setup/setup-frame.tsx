import { Link } from "@tanstack/react-router";
import { ArrowLeft, Check } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { PageChrome } from "@/components/ui/breadcrumbs";
import { Button } from "@/components/ui/button";
import { homeCrumb, projectCrumb, projectsCrumb, setupCrumb } from "@/features/navigation/crumbs";

const steps = ["Generate questions", "Review questions", "Write answers"];

export function SetupFrame({
  projectId,
  project,
  step,
  title,
  description,
  children,
  onBackToGenerate,
  backDisabled,
}: {
  projectId: string;
  project: string;
  step: number;
  title: string;
  description: string;
  children: ReactNode;
  onBackToGenerate?: () => void;
  backDisabled?: boolean;
}) {
  const page = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    page.current?.scrollIntoView({ block: "start" });
    heading.current?.focus({ preventScroll: true });
  }, [title]);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <PageChrome
        breadcrumbs={[
          homeCrumb(),
          projectsCrumb(),
          projectCrumb(projectId, project),
          setupCrumb(true),
        ]}
        actions={
          <Button asChild variant="ghost" size="compact">
            <Link to="/projects">
              <ArrowLeft className="size-3.5" aria-hidden="true" /> All projects
            </Link>
          </Button>
        }
        className="px-4 sm:px-6"
      />

      <main
        ref={page}
        className="mx-auto flex min-h-0 w-full max-w-[56rem] flex-1 flex-col px-5 pt-5 pb-5 sm:px-9 sm:pt-6 sm:pb-6"
        aria-labelledby="setup-heading"
      >
        <ol aria-label="Project setup progress" className="mb-5 grid shrink-0 grid-cols-3 gap-2 sm:gap-3">
          {steps.map((label, index) => {
            const isActive = index === step;
            const isComplete = index < step;
            const canGoBackToGenerate = index === 0 && step === 1 && Boolean(onBackToGenerate);
            const className = `flex min-w-0 items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left text-xs font-semibold transition-colors duration-150 sm:px-3.5 sm:text-sm ${
              isActive
                ? "border-primary/40 bg-accent/80 text-primary shadow-xs"
                : isComplete
                  ? "border-border/85 bg-card text-foreground"
                  : "border-border/75 bg-card/70 text-muted-foreground"
            } ${canGoBackToGenerate ? "cursor-pointer hover:border-primary/35 hover:bg-accent/50" : ""}`;
            const content = (
              <>
                <span
                  className={`grid size-6 shrink-0 place-items-center rounded-full text-xs transition-colors ${
                    isActive || isComplete
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted text-muted-foreground"
                  }`}
                  aria-hidden="true"
                >
                  {isComplete ? <Check className="size-3.5" /> : index + 1}
                </span>
                <span className="truncate">{label}</span>
                {isComplete && <span className="sr-only"> completed</span>}
              </>
            );
            return (
              <li key={label} aria-current={isActive ? "step" : undefined}>
                {canGoBackToGenerate ? (
                  <button
                    type="button"
                    className={`w-full ${className}`}
                    disabled={backDisabled}
                    onClick={onBackToGenerate}
                  >
                    {content}
                  </button>
                ) : (
                  <div className={className}>{content}</div>
                )}
              </li>
            );
          })}
        </ol>

        <div key={title} className="setup-enter flex min-h-0 flex-1 flex-col">
          <header className="mb-4 max-w-[40rem] shrink-0">
            <h1
              ref={heading}
              tabIndex={-1}
              id="setup-heading"
              className="arbor-heading-hero text-primary outline-none"
            >
              {title}
            </h1>
            <p className="mt-2 max-w-[58ch] text-[15px] leading-relaxed text-muted-foreground">{description}</p>
          </header>
          <div className="flex min-h-0 flex-1 flex-col">{children}</div>
        </div>
      </main>
    </div>
  );
}
