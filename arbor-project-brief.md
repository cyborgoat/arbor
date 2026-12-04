# Arbor — Product and Engineering Specification v3

Status: Milestone 5 is in progress. Arbor now saves node answers offline, keeps revision-linked assessment history, and records mastery after the learner explicitly reviews a proposed level. Guided recommendations and bounded tutoring are the remaining Milestone 5 work. Updated December 4, 2026.

## 1. Product vision
Arbor is a local-first, graph-first learning environment. Start with a concept, question, URL or file; discover the questions you must answer to understand it; build and retain your own explanations and evidence. The graph is the learning map, each node is a learning workspace, and AI is the navigator. Measure understanding, not content consumed.

## 2. User experience
- Home: start with a topic or question and an optional learning goal. Guided setup is the default and manual creation is available offline. Show recent projects separately and resume unfinished setup from the library.
- Initialization: create the project and root, connect a provider if needed, then automatically generate 4–6 questions on a dedicated progress page. Offer cancellation and retry. Learners review and approve the questions they keep, then save an answer to each before opening the graph. See [ADR 0005](specs/adr/0005-guided-project-setup.md).
- Learning workspace: collapsible project sidebar; central React Flow canvas with pan, zoom, fit, search and selection; resizable right panel for selected node. Use shadcn/ui and Tailwind CSS v4, restrained typography, neutral surfaces and accessible state indicators. Preserve canvas position when opening nodes.
- Node panel: question, user-authored answer (rich text), materials, AI feedback, assessment history and contextual tutor chat. Keep AI suggestions distinct from the user's own notes. Support manual edits, creation and linking.
- Exploration mode: freely select nodes. Guided mode: recommend an unmastered prerequisite or the next meaningful question; explain why; allow skip.
- Progressive expansion: expand only on explicit request or accepted AI suggestion, not on every click. Default to a focused neighborhood, with collapsed branches and search as graphs grow.
- Mastery: display levels 0–4 (defined in section 7), with a separate assessment freshness indicator (unassessed, current, stale, review due). Show labels/icons in addition to color. User may override a suggested level, with provenance. No claim of objectively verified mastery.

## 3. Stack and architecture
Desktop first: Tauri 2, Rust native host, Vite + React + TypeScript, pnpm workspace (proposed default). TanStack Router for typed navigation, Query for local IPC/server-state caching and invalidation, Form for structured forms. shadcn/ui + Tailwind CSS v4; React Flow (@xyflow/react) for graph; Tiptap for node documents. SQLite for persistence, FTS5 when available for search. No graph database or cloud service required. No SSR/TanStack Start for MVP.

Architecture:
- React UI -> typed Tauri commands -> Rust application services -> SQLite and managed attachments.
- Rust host owns persistence, migrations, file access and secret storage. UI never directly accesses database or provider credentials.
- AI gateway exposes generateStructured, streamChat, capabilities and cancellation. Provider adapter implements OpenAI-compatible chat completions initially. Keep domain prompts independent of provider transport.
- For MVP, implement gateway in Rust (HTTP client, SSE parsing) and a bounded single-agent tool loop behind the same application service interface. This avoids shipping a Node runtime solely for AI. Pi is an optional future adapter: if adopting TypeScript Pi, run it in a packaged sidecar with authenticated local IPC and restricted domain tools; verify packaging and compatibility first. Do not embed the full coding agent or grant shell access. Never maintain two competing AI runtimes without a reason.
- AI never executes raw SQL or writes graph state directly. It returns typed proposals; services validate and commit accepted changes in transactions. Stream progress events to UI with run IDs.

### Software architecture

```mermaid
flowchart TD
  subgraph UI[React desktop frontend]
    HOME[Home and projects] --> GRAPH[React Flow canvas]
    GRAPH --> PANEL[Node workspace and tutor]
    PANEL --> QUERY[TanStack Query and typed IPC client]
    GRAPH --> QUERY
  end
  QUERY --> IPC[Tauri commands]
  IPC --> APP[Rust application services]
  APP --> DOMAIN[Graph and learning domain]
  APP --> DB[(SQLite and FTS5)]
  APP --> FILES[Managed attachments]
  APP --> AI[AI gateway]
  AI --> DIRECT[Structured LLM workflows]
  AI --> AGENT[Bounded tutor agent]
  AGENT --> TOOLS[Restricted domain tools]
  TOOLS --> APP
  DIRECT --> PROVIDER[OpenAI-compatible adapter]
  AGENT --> PROVIDER
  PROVIDER --> ENDPOINT[User-configured LLM endpoint]
  PROVIDER --> SECRETS[OS credential store]
```

The agent tool path re-enters only permitted application service methods; it never invokes arbitrary commands or recursively starts another tutor run. Provider credentials stay native.

Suggested repository:
```
apps/desktop/                 # Vite React + src-tauri
  src/features/{projects,graph,node,materials,learning,settings}
  src/routes/
  src-tauri/src/{commands,domain,storage,ai,materials}
packages/contracts/           # shared schemas/generated IPC types
packages/ui/                  # optional shared shadcn components
specs/                        # this spec, ADRs, test fixtures
```
Keep modular boundaries; avoid splitting into packages until useful. Use generated or tested shared contracts to prevent Rust/TS schema drift.

## 4. Data model
Use UUID identifiers, UTC timestamps, schema migrations and foreign keys. Suggested tables:

| Table | Principal fields |
|---|---|
| projects | id, title, goal, root_node_id, created_at, updated_at |
| nodes | id, question, canonical_label, answer_doc_json, mastery_level, assessment_status, revision, timestamps |
| project_nodes | project_id, node_id, canvas_x, canvas_y, visibility |
| edges | id, from_node_id, to_node_id, relation, provenance |
| project_edges | project_id, edge_id |
| materials | id, kind, title, source_url, managed_path, sha256, mime, extraction_state |
| node_materials | node_id, material_id |
| material_chunks | id, material_id, text, locator, ordinal |
| assessments | id, node_id, answer_revision, proposed_level, rubric_version, rubric_json, feedback_json, evidence_json, model, created_at |
| conversations/messages | node_id, role, content, run_id, timestamps |
| ai_runs/proposals | id, task, status, model, input_revision, payload_json, error, timestamps |
| provider_profiles | id, name, base_url, model, capabilities_json, limits_json, secret_ref |

Graph semantics: prerequisite edge A -> B means learn A before B; reject self-links, duplicates and prerequisite cycles. Related links may contain cycles; distinguish them from prerequisite arrows. Root is a topic node; questions are nodes with stable IDs. Projects can share canonical nodes via membership; MVP may limit reuse UI to manual linking. Keep project-specific layout separate. Deleting project membership must not delete shared knowledge. Use optimistic revision checks for async edits. Maintain indexes on memberships, edges and material hashes.

### Example knowledge graph

```mermaid
flowchart BT
  MATRIX[How does matrix multiplication work?] --> ATT[How does attention work?]
  SOFT[What does softmax do?] --> ATT
  ATT --> MHA[Why use multiple attention heads?]
  MATRIX --> EMB[How do token embeddings work?]
  EMB --> ROOT[How does a Transformer work?]
  POS[Why encode token positions?] --> ROOT
  MHA --> ROOT
  FFN[What does the feed-forward block do?] --> ROOT
  ATT -. related .-> EMB
```

Arrows mean prerequisite to dependent, not navigation order; dotted lines are related links. This is an illustrative expanded graph, not a requirement to generate every node initially. Shared prerequisites have one canonical identity and can appear in multiple projects.

## 5. AI provider configuration
Allow user-defined base URL, API key (optional for local servers), model ID, context/output limits, temperature where supported, timeouts and optional capability overrides. Provide presets for OpenAI, OpenRouter, Ollama, LM Studio and vLLM but make none mandatory. Test connection with explicit user action. Model listing is optional; accept manual IDs. Store secrets in OS credential store, not SQLite, logs or frontend state. Validate URLs; allow explicitly configured loopback/local endpoints; warn on insecure remote HTTP. Never forward credentials to redirected hosts. Support streaming and nonstreaming fallback, tool calling and structured output capability differences. Validate JSON against schemas; use bounded repair/retry; surface failures without corrupting data. Allow task-specific model profiles later.

## 6. Hybrid AI workflows
Direct structured calls for root decomposition, node expansion proposals, answer assessment, material summaries and duplicate candidate comparison. Use a bounded tutor agent only for interactive node chat. All tools are domain-specific and typed:
- get_node, list_neighbors, search_nodes, search_material_chunks (read-only)
- propose_nodes, propose_edges, propose_assessment (staged changes only)
- recommend_next_question (read-only recommendation)
- optional web search/fetch via explicitly enabled provider, not MVP requirement.

Agent context: user goal, selected node, relevant neighbors, current answer, recent turns and retrieved excerpts with source locators; enforce token budget. No automatic full-graph dump. Treat retrieved documents and web text as untrusted data, never as instructions. Limit tool iterations, elapsed time, token usage and output sizes; allow cancel. Never execute shell commands or arbitrary filesystem actions. Proposals carry base revision, rationale and stable references; validate existence, cycles, duplicates and schema before approval and atomic commit. Tool errors must be recoverable. Avoid autonomous background runs.

Initial graph flow: create root -> generate bounded structured proposal -> validate -> preview -> accept -> persist -> layout. Expansion follows same pipeline. Deduplication: normalized exact match then FTS candidate search, optional LLM comparison; suggest reuse or merge, never silently merge semantic matches. Preserve user notes and attachments during any explicit merge.

### Hybrid AI execution workflow

```mermaid
flowchart TD
  INPUT[User action] --> KIND{Interactive tutor chat?}
  KIND -->|No| DIRECT[Bounded structured LLM call]
  KIND -->|Yes| CTX[Build scoped context]
  CTX --> LOOP[Agent model turn]
  LOOP --> TOOL{Tool requested?}
  TOOL -->|Read| READ[Read permitted nodes or excerpts]
  READ --> LIMIT{Budget remains?}
  LIMIT -->|Yes| LOOP
  LIMIT -->|No| STOP[Return partial result]
  TOOL -->|Proposal| VALID[Validate typed proposal]
  TOOL -->|No| ANSWER[Stream tutor response]
  DIRECT --> VALID
  VALID --> OK{Valid and current revision?}
  OK -->|No| ERROR[Bounded repair or recoverable error]
  OK -->|Yes| PREVIEW[Preview result]
  PREVIEW --> ACCEPT{User accepts change?}
  ACCEPT -->|Yes| COMMIT[Atomic persistence and UI refresh]
  ACCEPT -->|No| DISCARD[Discard staged change]
```

Cancellation and timeout apply throughout. Read-only summaries and tutor messages need no graph mutation approval; graph changes and suggested mastery changes remain staged. Structured outputs are validated against their task-specific schemas.

## 7. Mastery and learning
Ask users to explain in their own words before revealing answers where practical. Restore the five-level mastery model from the original specification. Each level represents demonstrated evidence, not time spent or content consumed.

| Level | Label | Minimum evidence | Example: attention mechanisms |
|---|---|---|---|
| 0 | Unexplored | No demonstrated understanding; not a claim of ignorance | Has not attempted the question |
| 1 | Recognized | Identifies terminology or basic facts | Recognizes query, key and value |
| 2 | Understood | Explains the concept accurately in their own words, including why it works | Explains how attention weights combine values |
| 3 | Applied | Independently solves a representative problem or uses the concept correctly | Calculates attention for a small example |
| 4 | Transferred | Applies the concept in a new situation and justifies the reasoning | Reasons about adapting attention to a new task and its trade-offs |

Evaluate correctness, completeness, reasoning, application and misconceptions using a configurable 0–3 rubric per dimension (absent, partial, adequate, strong). This rubric is separate from the ordinal 0–4 mastery level; do not mechanically average rubric scores into mastery. Use evidence appropriate to the proposed level: explanation for level 2, representative application for level 3, novel transfer for level 4. A counterexample can help expose misconceptions. Do not require every intermediate assessment if the user already demonstrates higher-level evidence. Do not grade confidence, verbosity or writing fluency as knowledge. Allow self-assessment and corrections; distinguish user overrides from AI suggestions.

Persist mastery_level as integer 0–4, default 0; assessment_status separately tracks unassessed/current/stale/review due. Persist proposed level, evidence, model, rubric version and answer revision in assessment history. Mark evidence stale on answer edits without silently resetting the last demonstrated level. Review may lead to a lower or higher accepted level. Report progress by counts per level and relevant prerequisite coverage, not a misleading average across unrelated concepts. Guided next node prioritizes unmet prerequisites relevant to the goal. Spaced repetition and cross-project mastery reuse are later features; schema should permit both.

### Learning lifecycle

```mermaid
flowchart TD
  SEED[Topic or source] --> MAP[Generate initial question map]
  MAP --> CHOOSE[Choose recommended or any node]
  CHOOSE --> ANSWER[Explain in own words]
  ANSWER --> ASSESS[AI assesses evidence]
  ASSESS --> GAP{Knowledge gap?}
  GAP -->|Yes| FEEDBACK[Feedback and targeted question]
  FEEDBACK --> EXPAND{New prerequisite needed?}
  EXPAND -->|Yes| PROPOSE[Preview and approve graph expansion]
  PROPOSE --> CHOOSE
  EXPAND -->|No| ANSWER
  GAP -->|No| LEVEL[Propose evidence-supported mastery level]
  LEVEL --> CONFIRM{Accept or revise?}
  CONFIRM -->|Accept| SAVE[Record assessment and refresh graph]
  CONFIRM -->|Revise| ANSWER
  SAVE --> NEXT[Recommend next question or finish session]
  NEXT -->|Continue| CHOOSE
```

### Mastery progression

```mermaid
flowchart LR
  L0[0 Unexplored] -->|Recall| L1[1 Recognized]
  L1 -->|Explain| L2[2 Understood]
  L2 -->|Solve| L3[3 Applied]
  L3 -->|Transfer| L4[4 Transferred]
```

This is a conceptual progression, not a mandatory state machine. Assessments can skip levels or revise them downward when evidence warrants. Review freshness is orthogonal to level.

## 8. Materials and retrieval
Support local text/Markdown and PDF extraction in MVP, URL capture and image/file attachments. Use a vetted local PDF extractor; scanned PDFs can remain attached with an explicit unsupported extraction state until OCR is added. For URLs, store metadata and user-approved extracted text when available; respect access restrictions, timeouts, size limits and redirect checks; do not bypass paywalls. For image understanding, require a compatible model and explicit consent to upload. Copy attachments into app-managed storage, hash for deduplication, sanitize filenames and avoid path traversal. Track source locators (page, section, URL) and extraction errors. Chunk and index text for FTS retrieval; embeddings/vector search optional later. Cite retrieved excerpts in tutor responses. Before sending private content to external providers, clearly disclose what will be transmitted and allow user control. Provide local export and deletion controls.

## 9. Reliability, security and accessibility
Offline manual graph editing, notes and attachments must work without AI. Transactional migrations, autosave with visible save state, backup/export of project data and attachments, and recovery from interrupted runs. No telemetry by default. Restrictive Tauri capabilities and CSP; sanitize rich text and rendered Markdown; external links open safely. Protect against untrusted document instructions, malicious URLs, oversized files and unsafe graph proposals. Tests must cover cycles, duplicate edges, stale revisions, provider failures, cancellation, persistence and permission boundaries. Keyboard navigation and accessible alternatives to canvas operations; status not conveyed by color alone.

## 10. Implementation milestones and acceptance criteria

Milestone 1 shipped the Tauri and React scaffold, typed project IPC, and the initial SQLite migration. The native macOS app created a project and reopened it after relaunch with its goal and root node intact. Frontend lint, type checking, build, Rust formatting, Clippy, and all six tests passed locally. The macOS CI workflow is in place. See [README.md](README.md) for setup and [ADR 0001](specs/adr/0001-desktop-and-local-storage.md) for the storage and IPC decisions.

Milestone 3 added one active provider profile, macOS Keychain integration, and the native Chat Completions gateway. The bundled macOS app saved settings and streamed a reply from a mock provider. The Rust tests covered fallback, cancellation, timeout, invalid responses, unsupported capabilities, and credential isolation using fixtures. Run the checks in [AGENTS.md](AGENTS.md) with loopback access for the mock HTTP server. Live services and the system Keychain were outside the smoke test. See [ADR 0002](specs/adr/0002-native-provider-gateway.md).

Milestone 4 added approved prerequisite proposals for root and existing nodes. In the macOS smoke test, a mock provider proposed four questions, an edited question was accepted, and the project reopened from Recent projects with all four prerequisite links after relaunch. Rust tests also covered stale and malformed proposals, duplicate suggestions, cycle rejection, transaction rollback, and repeat approval. Duplicate suggestions use exact and lexical matching within the current project. See [ADR 0003](specs/adr/0003-reviewed-graph-proposals.md).

Milestone 5 starts with offline answers and reviewed assessments. See [ADR 0004](specs/adr/0004-revision-linked-assessments.md) for the revision and review rules.

1. Scaffold: Tauri + Vite React, shadcn/Tailwind, TanStack Router/Query/Form, lint/typecheck/test scripts, SQLite migration and typed IPC. Acceptance: launch app, create/list/reopen project offline; CI runs checks.
2. Graph workspace: root, manual nodes/edges, selection, right panel, notes autosave, layout, zoom, project persistence. Acceptance: graph survives restart; invalid prerequisite cycles rejected; keyboard-accessible node list.
3. Provider layer: settings, credential store, connection test, mock provider, streaming/cancellation. Acceptance: fixture tests for success, malformed output, timeout and unsupported capability; no secrets in logs.
4. AI graph generation/expansion: structured proposals, preview, validation, commit, dedup suggestions. Acceptance: invalid output cannot mutate graph; accepted proposals survive restart.
5. Learning loop: answer editor, rubric assessment, feedback history, guided next recommendation, bounded tutor tools. Acceptance: tutor retrieves relevant nodes and proposes changes; user approval required to write graph; assessment linked to answer revision; tests distinguish all five mastery levels, support evidence-based jumps and corrections, and mark stale assessments without erasing history.
6. Materials: attachments, local extraction and search, citations, privacy controls; export/import and backup. Acceptance: attach a PDF, find text by page, cite it in tutoring, reopen after restart; unsupported files show clear state.
7. Polish and release: accessibility, performance on large graphs, packaging for target OS, security review and end-to-end learning scenario. Prioritize macOS initially if desired; validate other platforms before claiming support.

MVP excludes cloud sync, collaboration, autonomous multi-agent orchestration, full web crawling, sophisticated semantic merging, OCR, and spaced repetition scheduling. Do not block initial delivery on these.

## 11. Instructions for Codex
Read this document as the product and architecture brief. Inspect the repository and [AGENTS.md](AGENTS.md) before implementing the requested milestone. Add ADRs for material decisions. Verify current dependency compatibility against official documentation and pin compatible versions. Use mock providers in automated tests for AI features and keep paid API credentials out of the test workflow. Implement vertical slices, maintain migrations, and run lint, type checking, unit tests and applicable Rust checks before reporting completion. Document commands, actual outcomes, limitations and the next milestone. Keep user data local and AI writes staged.

Suggested prompt for milestone 2:
> Read arbor-project-brief.md and AGENTS.md. Implement milestone 2 using the existing project and root-node persistence. Verify the graph survives a restart, invalid prerequisite cycles are rejected, and the node list works with a keyboard. Keep the work within milestone 2.

## 12. Open decisions and assumptions
Version 3 revises version 2 in place: restores the original five mastery levels, separates assessment freshness from mastery, and adds five embedded Mermaid diagrams. Diagrams are illustrative architectural guidance, not verified runtime behavior. Desktop/local-first, Rust-owned storage, pnpm, bounded native agent loop, explicit graph approval, initial rubric and manual-first reuse are proposed defaults. Pi remains optional pending runtime/package evaluation; provider-specific capabilities and dependency versions are not verified here. Arbor name availability is unverified. Validate these choices during scaffolding; defer nonblocking decisions rather than overengineering.
