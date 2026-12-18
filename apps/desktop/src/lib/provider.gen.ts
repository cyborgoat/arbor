// Generated from Rust IPC types. See AGENTS.md.

export type ProviderConfig = { baseUrl: string, model: string, contextTokens: number | null, outputTokens: number, timeoutSeconds: number, temperature: number | null, streaming: boolean, structuredOutput: boolean, toolCalling: boolean, };

export type ProviderSettings = { id: string, name: string, isActive: boolean, config: ProviderConfig, hasApiKey: boolean, updatedAt: string, };

export type SaveProviderInput = { id: string | null, name: string, activate: boolean, config: ProviderConfig, apiKey: string | null, removeApiKey: boolean, };

export type ProviderError = "invalidName" | "invalidUrl" | "invalidModel" | "invalidLimits" | "invalidKey" | "keyEndpointChanged" | "notFound" | "credentialStore" | "credentialTooLong" | "credentialMissing" | "storage" | "notConfigured" | "testInProgress" | "cancelled" | "timeout" | "unreachable" | "redirect" | "authentication" | "rateLimited" | "requestRejected" | "unsupportedCapability" | "malformedResponse" | "responseTooLarge";

export type ConnectionMode = "streaming" | "nonStreaming" | "fallback";

export type ConnectionEvent = { "type": "receiving" } | { "type": "checkingStructuredOutput" } | { "type": "checkingToolCalling" } | { "type": "connected", mode: ConnectionMode, } | { "type": "failed", error: ProviderError, };
