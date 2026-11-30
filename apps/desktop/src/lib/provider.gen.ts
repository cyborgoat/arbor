// Generated from Rust IPC types. See AGENTS.md.

export type ProviderConfig = { baseUrl: string, model: string, contextTokens: number | null, outputTokens: number, timeoutSeconds: number, temperature: number | null, streaming: boolean, structuredOutput: boolean, toolCalling: boolean, };

export type ProviderSettings = { config: ProviderConfig, hasApiKey: boolean, };

export type SaveProviderInput = { config: ProviderConfig, apiKey: string | null, removeApiKey: boolean, };

export type ProviderError = "invalidUrl" | "invalidModel" | "invalidLimits" | "invalidKey" | "keyEndpointChanged" | "credentialStore" | "credentialMissing" | "storage" | "notConfigured" | "testInProgress" | "cancelled" | "timeout" | "unreachable" | "redirect" | "authentication" | "rateLimited" | "requestRejected" | "unsupportedCapability" | "malformedResponse" | "responseTooLarge";

export type ConnectionMode = "streaming" | "nonStreaming" | "fallback";

export type ConnectionEvent = { "type": "receiving" } | { "type": "checkingStructuredOutput" } | { "type": "checkingToolCalling" } | { "type": "connected", mode: ConnectionMode, } | { "type": "failed", error: ProviderError, };
