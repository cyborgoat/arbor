import { describe, expect, it } from "vitest";

import type { SearchSettings } from "@/lib/search.gen";
import { providerDefaults, searchKeyState, searchProviders } from "./search-providers";

const saved: SearchSettings = {
  id: "fixture",
  config: {
    kind: "tavily",
    baseUrl: searchProviders.tavily.baseUrl,
    enabledForGeneration: true,
    maxResults: 5,
    timeoutSeconds: 20,
  },
  hasApiKey: true,
  updatedAt: "2026-12-19T00:00:00Z",
};

describe("search provider changes", () => {
  it.each(["brave", "exa"] as const)("requires a fresh key for %s, even on a shared proxy", (kind) => {
    const draft = providerDefaults(kind);
    expect(draft.apiKey).toBe("");
    expect(draft.enabledForGeneration).toBe(false);
    const proxy = { ...draft, baseUrl: saved.config.baseUrl };
    expect(searchKeyState(saved, proxy)).toEqual({ saved: false, needsReplacement: true });
    expect(searchKeyState(saved, { ...proxy, apiKey: "new" }).needsReplacement).toBe(false);
    expect(searchKeyState(saved, { ...proxy, removeApiKey: true }).needsReplacement).toBe(false);
  });

  it("recognizes a saved key only for the original destination", () => {
    const draft = providerDefaults("tavily");
    expect(searchKeyState(saved, { ...draft, baseUrl: draft.baseUrl + "/" }).saved).toBe(true);
    expect(searchKeyState(saved, { ...draft, baseUrl: "https://other.test" }).needsReplacement).toBe(true);
    expect(searchKeyState(null, draft).saved).toBe(false);
  });
});
