# 0002. Native provider gateway

**Status** Accepted

Arbor stores one active OpenAI-compatible provider profile in SQLite. The profile holds the API base URL, model, limits, capability settings, and whether a key is configured. Its UUID identifies the item in macOS Keychain. Each key is bound to the normalized base URL, so changing the endpoint requires replacing or removing the key. Rust checks the binding before each use. The webview sends a new key once through a write-only field and receives only the saved-key indicator. Keyless endpoints work without access to an OS credential store. macOS is the first platform with credential storage.

Rust calls Chat Completions using reqwest with system certificate trust. The client connects directly to the configured endpoint and rejects redirects. The settings screen warns about unencrypted HTTP outside loopback. Raw responses and upstream errors stay inside the gateway. The UI receives progress and sanitized outcome codes through a Tauri channel dedicated to the connection test. Graph proposals and assessments use locally validated, typed results. See [reviewed graph proposals](0003-reviewed-graph-proposals.md) and [revision-linked assessments](0004-revision-linked-assessments.md).

The connection test sends a fixed prompt with no project data. A single deadline and cancellation token cover the test requests, including the optional JSON schema and tool-call probes. When the endpoint explicitly rejects streaming, Arbor retries with a nonstreaming request. The test verifies tool-call output without invoking a tool. Fixture tests exercise the real HTTP adapter against a mock server bound to loopback.

[OpenAI Chat Completions](https://developers.openai.com/api/reference/resources/chat) · [reqwest client](https://docs.rs/reqwest/0.13.5/reqwest/struct.ClientBuilder.html) · [macOS Keychain API](https://docs.rs/security-framework/3.7.0/security_framework/passwords/index.html) · [Tauri channels](https://v2.tauri.app/develop/calling-frontend/#channels)
