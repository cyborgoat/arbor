// Generated from Rust IPC types. See AGENTS.md.

export type SearchKind = "tavily" | "brave" | "exa";

export type SearchConfig = { kind: SearchKind, baseUrl: string, enabledForGeneration: boolean, maxResults: number, timeoutSeconds: number, };

export type SearchSettings = { id: string, config: SearchConfig, hasApiKey: boolean, updatedAt: string, };

export type SaveSearchInput = { config: SearchConfig, apiKey: string | null, removeApiKey: boolean, };

export type WebSource = { title: string, url: string, snippet: string, };

export type SearchError = "invalidUrl" | "invalidLimits" | "invalidKey" | "keyEndpointChanged" | "credentialStore" | "credentialTooLong" | "credentialMissing" | "storage" | "notConfigured" | "testInProgress" | "cancelled" | "timeout" | "unreachable" | "redirect" | "authentication" | "rateLimited" | "requestRejected" | "malformedResponse" | "responseTooLarge";
