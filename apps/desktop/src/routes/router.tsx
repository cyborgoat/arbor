import { createRootRoute, createRoute, createRouter, Link, redirect } from "@tanstack/react-router";
import { Home } from "./home";
import { MaterialPage } from "./material";
import { ProjectPage } from "./project";
import { ProjectSetupPage } from "./project-setup";
import { SettingsPage } from "./settings";
import { Shell } from "./shell";

type ProjectSearch = {
  node?: string;
  section?: "materials";
};

function projectSearch(search: Record<string, unknown>): ProjectSearch {
  const result: ProjectSearch = {};
  if (typeof search.node === "string" && search.node.length > 0) {
    result.node = search.node;
  }
  if (search.section === "materials") {
    result.section = "materials";
  }
  return result;
}

const rootRoute = createRootRoute({
  component: Shell,
  notFoundComponent: () => (
    <main className="mx-auto max-w-[45rem] px-5 py-12 sm:px-8">
      <h1 className="arbor-heading-page text-primary">Page not found</h1>
      <Link to="/" className="mt-4 inline-block rounded-sm font-semibold text-primary underline">
        All projects
      </Link>
    </main>
  ),
});

const home = createRoute({ getParentRoute: () => rootRoute, path: "/", component: Home });
const projectsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/projects",
  beforeLoad: () => { throw redirect({ to: "/", replace: true }); },
});
const project = createRoute({
  getParentRoute: () => rootRoute,
  path: "/projects/$projectId",
  validateSearch: projectSearch,
  component: ProjectPage,
});

const material = createRoute({
  getParentRoute: () => rootRoute,
  path: "/projects/$projectId/nodes/$nodeId/materials/$materialId",
  validateSearch: (search: Record<string, unknown>): { edit?: boolean } =>
    search.edit === true ? { edit: true } : {},
  component: MaterialPage,
});

const settings = createRoute({
  getParentRoute: () => rootRoute,
  path: "/settings",
  component: SettingsPage,
});

const setup = createRoute({
  getParentRoute: () => rootRoute,
  path: "/projects/$projectId/setup",
  validateSearch: (search: Record<string, unknown>): { start?: boolean } =>
    search.start === true ? { start: true } : {},
  component: ProjectSetupPage,
});

export const router = createRouter({
  routeTree: rootRoute.addChildren([home, projectsRoute, project, material, setup, settings]),
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
