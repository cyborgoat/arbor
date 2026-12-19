import { Check } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { PageChrome } from "@/components/ui/breadcrumbs";
import { ArborHome, projectCrumb, projectsCrumb } from "@/features/navigation/crumbs";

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
        leading={<ArborHome />}
        breadcrumbs={[
          projectsCrumb(),
          projectCrumb(projectId, project),
          { label: "Setup" },
        ]}
      />

      <main
        ref={page}
        className="mx-auto flex min-h-0 w-full max-w-[56rem] flex-1 flex-col px-5 pt-5 pb-5 sm:px-9 sm:pt-6 sm:pb-6"
        aria-labelledby="setup-heading"
      >
        <ol aria-label="Project setup progress" className="mb-6 flex shrink-0 items-center gap-3 sm:gap-5">
          {steps.map((label, index) => {
            const isActive = index === step;
            const isComplete = index < step;
            const canGoBackToGenerate = index === 0 && step === 1 && Boolean(onBackToGenerate);
            const className = `flex min-w-0 items-center gap-2 rounded-sm py-1.5 text-left text-xs transition-colors sm:text-sm ${
              isActive
                ? "font-semibold text-primary"
                : isComplete
                  ? "font-medium text-foreground"
                  : "text-muted-foreground"
            } ${canGoBackToGenerate ? "cursor-pointer hover:underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring/60" : ""}`;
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
              <li
                key={label}
                aria-current={isActive ? "step" : undefined}
                className="flex min-w-0 items-center gap-3 not-last:flex-1 not-last:after:h-px not-last:after:flex-1 not-last:after:bg-border sm:gap-5"
              >
                {canGoBackToGenerate ? (
                  <button
                    type="button"
                    className={className}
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
