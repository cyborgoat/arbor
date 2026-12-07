import { Link } from "@tanstack/react-router";
import { ArrowLeft, Check } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";

const steps = ["Generate questions", "Review questions", "Write answers"];

export function SetupFrame({ project, step, title, description, children }: {
  project: string;
  step: number;
  title: string;
  description: string;
  children: ReactNode;
}) {
  const page = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    page.current?.scrollIntoView({ block: "start" });
    heading.current?.focus({ preventScroll: true });
  }, [title]);

  return (
    <main ref={page} className="mx-auto w-full max-w-[57rem] px-5 pt-6 pb-10 sm:px-9 sm:pt-9" aria-labelledby="setup-heading">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <p className="min-w-0 text-sm font-semibold wrap-anywhere text-primary">{project}</p>
        <Link to="/" className="inline-flex shrink-0 items-center gap-1.5 rounded text-sm font-medium text-muted-foreground hover:text-primary">
          <ArrowLeft size={15} aria-hidden="true" /> Back to projects
        </Link>
      </div>
      <ol aria-label="Project setup progress" className="mb-7 grid grid-cols-3 gap-2 sm:gap-3">
        {steps.map((label, index) => (
          <li
            key={label}
            aria-current={index === step ? "step" : undefined}
            className={`flex min-w-0 flex-wrap items-center gap-2 rounded-lg border px-2.5 py-2 text-xs font-semibold sm:px-3.5 sm:text-sm ${index === step ? "border-primary bg-accent text-primary" : "border-border bg-card text-muted-foreground"}`}
          >
            <span className={`grid size-6 shrink-0 place-items-center rounded-full ${index <= step ? "bg-primary text-primary-foreground" : "bg-muted"}`}
              aria-hidden="true">
              {index < step ? <Check size={13} /> : index + 1}
            </span>
            {label}
            {index < step && <span className="sr-only"> completed</span>}
          </li>
        ))}
      </ol>
      <div key={title} className="setup-enter">
        <header className="mb-6 max-w-[40rem]">
          <h1 ref={heading} tabIndex={-1} id="setup-heading"
            className="font-display text-[clamp(2.65rem,7vw,4.25rem)] leading-[0.98] tracking-tight text-primary">
            {title}
          </h1>
          <p className="mt-3 max-w-[58ch] text-base leading-relaxed text-muted-foreground">{description}</p>
        </header>
        {children}
      </div>
    </main>
  );
}
