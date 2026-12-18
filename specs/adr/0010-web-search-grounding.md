# 0010. Web search grounding for structured generation

**Status** Accepted

Arbor can optionally ground structured AI jobs (starter and graph proposals, answer assessment, and study guides) with fresh web excerpts from a dedicated search API. Search runs in Rust **before** `ProviderGateway::generate_json`, not as a model tool loop. Results are injected into the JSON user context as `webSources` and treated as untrusted data. The bounded tutor tool path remains future work and can reuse the same client later.

## Decisions

- **Tavily first.** The first search backend is Tavily (`POST {base}/search` with a Bearer key). The config stores a `kind` so Brave or Serper can share the same settings and client shape later.
- **Pre-retrieve, not tool calling.** Structured generation stays single-shot. Arbor builds a short query from the node question (and optional learning goal), calls the search API, and appends excerpts to the prompt. `tool_calling` on the LLM profile stays unrelated.
- **Opt-in and soft-fail.** Generation use is off until the user saves a key and enables it in Settings. Missing config, auth failure, timeout, or malformed search responses do not fail the job; generation continues without `webSources`.
- **Privacy.** Question text (and goal when present) may leave the device to the search provider when enabled. Learner answers and attachment bytes are never sent to search. Retrieved text is never treated as system instructions. Keys live in macOS Keychain or Windows Credential Manager, bound to the search base URL, matching the LLM provider pattern.
- **One search profile.** MVP stores a single search settings row (not multi-profile). Defaults: disabled, max five results, ~20s timeout so search does not dominate the LLM deadline.

## Consequences

Settings gains a Web search panel (preset, key, enable toggle, Test search). Proposal, assessment, and study-guide prompts accept optional `webSources` for grounding; study guides do not append a References section from search hits. Response schemas stay unchanged. Fixture tests cover the Tavily HTTP adapter against a loopback mock. Study guide generation reports progress stages (preparing, searching, results found, generating, writing).

See [native provider gateway](0002-native-provider-gateway.md), [node attachments](0007-graph-centers-and-node-attachments.md), and the hybrid workflows section of the project brief.
