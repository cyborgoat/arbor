import { Link } from "@tanstack/react-router";
import type { BreadcrumbItem } from "@/components/ui/breadcrumbs";

const crumbLink = "flex h-8 min-w-0 items-center rounded-md px-1.5 font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-offset-0";

export function ArborHome({ onClick }: { onClick?: () => void }) {
  return (
    <Link
      to="/"
      aria-label="Arbor · All projects"
      title="All projects"
      onClick={onClick}
      className="flex h-9 shrink-0 items-center gap-2 rounded-lg pr-1.5 text-[16px] font-semibold tracking-tight transition-opacity hover:opacity-75"
    >
      <img src="/arbor-icon.svg" alt="" width={28} height={28} />
      Arbor
    </Link>
  );
}

export function projectsCrumb(): BreadcrumbItem {
  return {
    label: "Projects",
    node: <Link to="/" className={crumbLink}>Projects</Link>,
  };
}

export function projectCrumb(projectId: string, title: string): BreadcrumbItem {
  return {
    label: title,
    node: (
      <Link
        to="/projects/$projectId"
        params={{ projectId }}
        search={{}}
        title={title}
        className={crumbLink}
      >
        <span className="truncate">{title}</span>
      </Link>
    ),
  };
}
