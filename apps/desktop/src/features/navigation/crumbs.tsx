import { Link } from "@tanstack/react-router";
import type { BreadcrumbItem } from "@/components/ui/breadcrumbs";
import type { ProjectSearch } from "@/routes/router";

export function homeCrumb(current = false): BreadcrumbItem {
  return current
    ? { label: "Home" }
    : { label: "Home", node: <Link to="/">Home</Link> };
}

export function projectsCrumb(current = false): BreadcrumbItem {
  return current
    ? { label: "Projects" }
    : { label: "Projects", node: <Link to="/projects">Projects</Link> };
}

export function settingsCrumb(current = false): BreadcrumbItem {
  return current
    ? { label: "Settings" }
    : { label: "Settings", node: <Link to="/settings">Settings</Link> };
}

export function projectCrumb(
  projectId: string,
  title: string,
  options?: { current?: boolean; search?: ProjectSearch },
): BreadcrumbItem {
  if (options?.current) {
    return { label: title };
  }
  return {
    label: title,
    node: (
      <Link
        to="/projects/$projectId"
        params={{ projectId }}
        search={options?.search ?? {}}
        title={title}
      >
        {title}
      </Link>
    ),
  };
}

export function setupCrumb(current = true): BreadcrumbItem {
  return current
    ? { label: "Setup" }
    : {
        label: "Setup",
        node: <span>Setup</span>,
      };
}

/** Shell routes that share the global top chrome. */
export function shellBreadcrumbs(input: {
  isHome: boolean;
  isProjects: boolean;
  isSettings: boolean;
}): BreadcrumbItem[] {
  if (input.isSettings) {
    return [homeCrumb(), settingsCrumb(true)];
  }
  if (input.isProjects) {
    return [homeCrumb(), projectsCrumb(true)];
  }
  if (input.isHome) {
    return [homeCrumb(true)];
  }
  return [homeCrumb(true)];
}
