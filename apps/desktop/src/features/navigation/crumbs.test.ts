import { describe, expect, it } from "vitest";
import { shellBreadcrumbs } from "./crumbs";

describe("shellBreadcrumbs", () => {
  it("marks Home as current on the home route", () => {
    expect(shellBreadcrumbs({ isHome: true, isProjects: false, isSettings: false })).toEqual([
      { label: "Home" },
    ]);
  });

  it("links Home under Projects and Settings", () => {
    const projects = shellBreadcrumbs({ isHome: false, isProjects: true, isSettings: false });
    expect(projects[0]?.label).toBe("Home");
    expect(projects[0]?.node).toBeTruthy();
    expect(projects[1]).toEqual({ label: "Projects" });

    const settings = shellBreadcrumbs({ isHome: false, isProjects: false, isSettings: true });
    expect(settings[1]).toEqual({ label: "Settings" });
  });
});
