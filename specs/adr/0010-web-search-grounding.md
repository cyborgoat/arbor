# 0010. Web search grounding for structured generation

**Status** Accepted

Arbor can optionally ground structured AI jobs (starter and graph proposals, answer assessment, and study guides) with fresh web excerpts from a dedicated search API. Search runs in Rust **before** `ProviderGateway::generate_json`, not as a model tool loop. Results are injected into the JSON user context as `webSources` and treated as untrusted data. The bounded tutor tool path remains future work and can reuse the same client later.

## Decisions

- **Provider selection.** The saved `kind` selects Tavily, Brave Web Search, or Exa. The Rust client selects the request path, authentication header and response format. It normalizes Tavily content, Brave descriptions and Exa highlights into bounded `WebSource` entries.
- **Credential binding.** Migration 0018 preserves the existing Tavily settings and keychain account. Tavily retains its original URL binding. Brave and Exa include the provider kind in the credential binding so switching APIs at a shared proxy requires a fresh key. Changing the provider in the form clears any draft key and turns off generation in the draft.
- **Pre-retrieve, not tool calling.** Structured generation stays single-shot. Arbor builds a short query from the node question (and optional learning goal), calls the search API, and appends excerpts to the prompt. `tool_calling` on the LLM profile stays unrelated.
- **Opt-in and soft-fail.** Generation use is off until the user saves a key and enables it in Settings. Missing config, auth failure, timeout, or malformed search responses do not fail the job; generation continues without `webSources`.
- **Privacy.** Question text (and goal when present) may leave the device to the search provider when enabled. Learner answers and attachment bytes are never sent to search. Retrieved text is never treated as system instructions. Keys live in macOS Keychain or Windows Credential Manager, bound to the search base URL, matching the LLM provider pattern.
- **One search profile.** MVP stores a single search settings row (not multi-profile). Defaults: disabled, max five results, ~20s timeout so search does not dominate the LLM deadline.

## Consequences

The Web search panel offers provider presets and setup instructions. Proposal, assessment, and study-guide prompts accept optional `webSources` for grounding. Study guides do not append a References section from search hits. Response schemas stay unchanged. Loopback fixtures exercise all three adapters without live credentials. Study guide generation reports progress stages (preparing, searching, results found, generating, writing).

See [native provider gateway](0002-native-provider-gateway.md), [node attachments](0007-graph-centers-and-node-attachments.md), and the hybrid workflows section of the project brief.
