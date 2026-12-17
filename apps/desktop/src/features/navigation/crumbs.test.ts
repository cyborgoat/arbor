import { describe, expect, it } from "vitest";
import { projectCrumb, projectsCrumb } from "./crumbs";

describe("project breadcrumbs", () => {
  it("links Projects to the home grid", () => {
    expect(projectsCrumb()).toMatchObject({ label: "Projects", node: { props: { to: "/" } } });
  });

  it("links the project title to its graph without opening a node dialog", () => {
    expect(projectCrumb("p", "Forests").node).toMatchObject({
      props: { to: "/projects/$projectId", params: { projectId: "p" }, search: {} },
    });
  });
});
