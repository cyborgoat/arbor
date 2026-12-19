import type { SearchKind, SearchSettings } from "@/lib/search.gen";

export const searchProviders = {
  tavily: {
    name: "Tavily",
    baseUrl: "https://api.tavily.com",
    dashboard: "app.tavily.com",
    help: "Create a Tavily API key for basic search.",
  },
  brave: {
    name: "Brave Search",
    baseUrl: "https://api.search.brave.com",
    dashboard: "api-dashboard.search.brave.com",
    help: "Choose a plan with Web Search access, then create a key under API Keys.",
  },
  exa: {
    name: "Exa",
    baseUrl: "https://api.exa.ai",
    dashboard: "dashboard.exa.ai",
    help: "Create an Exa API key for search with highlights.",
  },
} satisfies Record<SearchKind, { name: string; baseUrl: string; dashboard: string; help: string }>;

export function providerDefaults(kind: SearchKind) {
  return {
    kind,
    baseUrl: searchProviders[kind].baseUrl,
    apiKey: "",
    removeApiKey: false,
    enabledForGeneration: false,
  };
}

export function searchKeyState(
  settings: SearchSettings | null,
  draft: ReturnType<typeof providerDefaults>,
) {
  const changed = Boolean(settings?.hasApiKey && (
    settings.config.kind !== draft.kind ||
    settings.config.baseUrl !== draft.baseUrl.trim().replace(/\/+$/, "")
  ));
  const saved = Boolean(settings?.hasApiKey && !changed && !draft.removeApiKey);
  const needsReplacement = changed && !draft.apiKey.trim() && !draft.removeApiKey;
  return { saved, needsReplacement };
}
