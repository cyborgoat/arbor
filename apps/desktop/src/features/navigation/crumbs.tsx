import { Link } from "@tanstack/react-router";
import type { BreadcrumbItem } from "@/components/ui/breadcrumbs";

export function projectsCrumb(): BreadcrumbItem {
  return { label: "Projects", node: <Link to="/">Projects</Link> };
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
      >
        {title}
      </Link>
    ),
  };
}
