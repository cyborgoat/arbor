# Arbor — Product and Engineering Specification v3

Milestone 5 is in progress. Offline answers, revision-linked assessments with auto-recorded mastery, and assessment history (including deletes with mastery fallback) are implemented. Fused study aids (optional study guides and onboarding **I don’t know**) sit alongside the learning loop. Guided next-question recommendations and bounded tutoring remain planned. Milestone 6 includes local node attachments, project bundles, and optional folder sync. See the [README](README.md) for current features and setup.

## 1. Product vision
Arbor is a local-first, graph-first learning environment. Start with a concept, question, URL or file; discover the questions you must answer to understand it; build and retain your own explanations and evidence. The graph is the learning map, each node is a learning workspace, and AI is the navigator. Measure understanding, not content consumed. There is one fused workspace—not separate Learning and Assessment project modes. Optional AI study guides never write mastery.

## 2. User experience
- Home shows a compact, searchable **Recent projects** list, including unfinished setup. **New project** opens a dialog with a topic or question and an optional learning goal. Guided setup is the default, and manual creation works offline. Home, settings, and setup have no sidebar.
- Guided setup creates the project and root, prompts for a provider if needed, then asks for confirmation before generating 4–6 starter questions on a dedicated progress page with cancellation and retry. Learners edit or remove suggestions, answer each question or choose **I don’t know**, then **Initialize project**, which finishes setup, assesses starter answers with a progress list (skipping local don’t-know assessments), shows an onboarding summary of starter mastery, and lets the learner enter the graph. Review can go back to regenerate; answers do not undo an accepted question set. [Guided setup decision](specs/adr/0005-guided-project-setup.md) · [Fused study aids](specs/adr/0009-fused-study-aids.md)
- Projects open on the full React Flow graph with pan, zoom, fit, selection, and a searchable node list. Learners can filter by prerequisite depth and branch direction, arrange the graph around any node, and return to the project topic. [Graph center decision](specs/adr/0007-graph-centers-and-node-attachments.md)
- The resizable **Materials** sidebar shows one filename per row with local filename and question search, type and node filters, and date or name sorting. **Open question** in the file menu opens the linked node. Node details list the files below the assessment history. **New Markdown** and **Add file** use the filtered node or a searchable picker. Opening a file replaces the canvas. Selecting the project name restores the graph viewport and filters during the current project session.
- A centered node dialog shows the question, learning goal, mastery, and progress history. The action row groups study guides, answer assessment, and question expansion. The project topic offers **Generate questions**. The **…** menu contains graph centering and deletion where available. Right-click a node to **Manage files**. [Layered graph and guide actions](specs/adr/0012-layered-graph-and-guides.md)
- Generation, assessment, and provider tests require confirmation. One confirmation covers the displayed batch of pending setup assessments. The prompt discloses optional web search. Learners separately approve graph changes after reviewing the suggestions.
- Mastery levels 0–4 use labels as well as color. Assessments record the proposed level automatically. The highest remaining assessment determines mastery unless the learner sets a manual override. Freshness is shown separately as unassessed, current, or stale. See [Mastery and learning](#7-mastery-and-learning).
- Guided next-question recommendations, contextual tutor chat, rich-text answers, and a review-due state are planned. A recommendation should explain its relevance and allow the learner to skip it.

## 3. Stack and architecture
The app uses a Tauri 2 and Rust native host with a Vite, React, and TypeScript frontend in a pnpm workspace. TanStack Router handles typed navigation, Query caches native reads and invalidates them after writes, and Form handles structured forms. The UI uses shadcn/ui, Tailwind CSS v4, and React Flow. SQLite persists user data and FTS5 finds lexical duplicate candidates within a project. Tiptap remains a candidate for future rich-text answers.

React reaches SQLite through typed Tauri commands and Rust services. Rust owns migrations, file access, and credentials. The native AI gateway uses OpenAI-compatible Chat Completions for connection testing and structured generation. Rust validates proposals and commits accepted changes in transactions.

### Target architecture for tutoring

The planned bounded tutor loop uses the same Rust service layer and restricts tool calls to permitted domain operations. Pi remains an optional future adapter, subject to packaging and compatibility checks. Any sidecar would require authenticated local IPC and restricted domain tools.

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
  APP --> DB[(SQLite, FTS5, and attachment bytes)]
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

The desktop app lives in [apps/desktop](apps/desktop). React routes and features live under `src`, alongside the IPC clients and generated TypeScript declarations in `src/lib`. Rust services and migrations live under `src-tauri`. [Conventions and contract checks](AGENTS.md)

## 4. Data model
Use UUID identifiers, UTC timestamps, forward-only migrations, and foreign keys. The [SQL migrations](apps/desktop/src-tauri/migrations) define the schema.

| Tables | Data |
|---|---|
| `projects`, `project_setup_questions` | Project topic, optional goal, graph revision, and guided setup checklist |
| `nodes`, `node_questions` | Canonical questions, notes, answers, mastery and revision data, plus the FTS5 question index |
| `project_nodes`, `project_graph_centers`, `project_layout_routes` | Project membership, canvas positions, selected center, and saved prerequisite routes |
| `edges`, `project_edges` | Canonical prerequisite and related links and their project memberships |
| `graph_proposals`, `assessments` | Staged graph changes and revision-linked assessments with auto-recorded mastery, answer snapshots, and history |
| `project_folder`, `folder_files` | Optional local folder and content hashes for Markdown synchronization |
| `materials`, `node_materials` | Content-addressed attachment bytes and each node’s attachment filenames |
| `provider_profiles` | Active endpoint, model, limits, capability settings, and saved-key indicator |

Graph semantics: prerequisite edge A -> B means learn A before B; reject self-links, duplicates and prerequisite cycles. Related links may contain cycles; distinguish them from prerequisite arrows. Root is a topic node; questions are nodes with stable IDs. Projects can share canonical nodes via membership; MVP may limit reuse UI to manual linking. Keep project-specific layout separate. Deleting project membership must not delete shared knowledge. Use optimistic revision checks for async edits. Maintain indexes on memberships, edges and material hashes.

### Example knowledge graph

```mermaid
flowchart RL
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
Settings provide one active OpenAI-compatible profile with a base URL, manually entered model ID, optional API key, limits, timeout, temperature, and capability settings. Presets cover OpenAI, OpenRouter, Ollama, LM Studio, and vLLM. **Test connection** uses a fixed prompt and can probe streaming, structured outputs, and tool calls. The native gateway validates responses and keeps keys in macOS Keychain or Windows Credential Manager. Model listing and task-specific profiles remain future options. [Native provider gateway](specs/adr/0002-native-provider-gateway.md)

## 6. Hybrid AI workflows
The current app uses structured calls for starter questions, graph expansion, study guides, and answer assessment. Duplicate suggestions use exact and lexical matching within the current project. Material summaries and model-assisted duplicate comparison remain planned. A future bounded tutor handles interactive node chat through typed domain tools.
- get_node, list_neighbors, search_nodes, search_material_chunks (read-only)
- propose_nodes, propose_edges, propose_assessment (staged changes only)
- recommend_next_question (read-only recommendation)
- optional web search/fetch via explicitly enabled provider, not MVP requirement.

Agent context: user goal, selected node, relevant neighbors, current answer, recent turns and retrieved excerpts with source locators; enforce token budget. No automatic full-graph dump. Treat retrieved documents and web text as untrusted data, never as instructions. Limit tool iterations, elapsed time, token usage and output sizes; allow cancel. Never execute shell commands or arbitrary filesystem actions. Proposals carry base revision, rationale and stable references; validate existence, cycles, duplicates and schema before approval and atomic commit. Tool errors must be recoverable. Avoid autonomous background runs.

Initial graph flow: create root -> generate bounded structured proposal -> validate -> preview -> accept -> persist -> layout. Expansion follows same pipeline. Deduplication: normalized exact match then FTS candidate search, optional LLM comparison; suggest reuse or merge, never silently merge semantic matches. Preserve user notes and attachments during any explicit merge.

### Target workflow with tutoring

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

Cancellation and timeout apply throughout. Read-only summaries and tutor messages need no graph mutation approval; graph changes remain staged for review. Answer assessments auto-commit the proposed mastery level with an answer snapshot. Structured outputs are validated against their task-specific schemas.

## 7. Mastery and learning
Ask users to explain in their own words before revealing answers where practical. Reading a generated study guide never changes mastery. Arbor uses five mastery levels. Each level represents demonstrated evidence, not time spent or content consumed.

| Level | Label | Minimum evidence | Example: attention mechanisms |
|---|---|---|---|
| 0 | Unexplored | No demonstrated understanding; not a claim of ignorance | Has not attempted the question |
| 1 | Recognized | Identifies terminology or basic facts | Recognizes query, key and value |
| 2 | Understood | Explains the concept accurately in their own words, including why it works | Explains how attention weights combine values |
| 3 | Applied | Independently solves a representative problem or uses the concept correctly | Calculates attention for a small example |
| 4 | Transferred | Applies the concept in a new situation and justifies the reasoning | Reasons about adapting attention to a new task and its trade-offs |

Evaluate correctness, completeness, reasoning, application and misconceptions using a configurable 0–3 rubric per dimension (absent, partial, adequate, strong). This rubric is separate from the ordinal 0–4 mastery level; do not mechanically average rubric scores into mastery. Use evidence appropriate to the proposed level: explanation for level 2, representative application for level 3, novel transfer for level 4. A counterexample can help expose misconceptions. Do not require every intermediate assessment if the user already demonstrates higher-level evidence. Do not grade confidence, verbosity or writing fluency as knowledge. Learners can re-assess with a revised answer or delete an auto-recorded assessment to correct progress history.

Arbor persists mastery as a level from 0 to 4, with a default of 0. The current answer revision and the last recorded mastery revision determine freshness. Assessment history records the proposal, evidence, model, rubric version, answer revision, and a snapshot of the assessed answer. Deleting an assessment recalculates the highest remaining level. Resetting manual mastery or matching that level clears the override. The last recorded level remains visible after an edit makes it stale. Future progress summaries should report counts by level and prerequisite coverage. Guided recommendations should prioritize unmet prerequisites relevant to the goal. [Revision-linked assessment decision](specs/adr/0004-revision-linked-assessments.md)

### Target learning lifecycle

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
  GAP -->|No| SAVE[Auto-record mastery and refresh graph]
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

Arbor stores supported local text, Markdown, image, and PDF attachments up to 10 MiB per file. Attachments belong to canonical nodes, and duplicate content shares the same stored bytes. The app previews text and images and can save a copy of any supported file. Project attachments stay local. When learners import text into an answer, the assessment sends that text after confirmation. AI can generate a Markdown study guide per node with a model-chosen title. Guides appear in Materials when ready and never fill the learner’s answer. [Node attachment decision](specs/adr/0007-graph-centers-and-node-attachments.md) · [Fused study aids](specs/adr/0009-fused-study-aids.md)

Settings can connect one local folder for all projects. Rust exports files by project and node UUID and imports edits to tracked Markdown. Concurrent changes preserve the external version in a separate file. Other formats are export-only. Disconnecting leaves copies in place. [Project folder decision](specs/adr/0011-project-folder.md) · [Materials and stable node directories](specs/adr/0013-project-materials.md)

Projects can be backed up and moved between installations as local `.arbor` bundles, including their attachments. The remaining materials work covers extraction, retrieval, citations, and URL capture. [Project bundle decision](specs/adr/0008-project-bundles.md)
Support local text/Markdown and PDF extraction in MVP, URL capture and image/file attachments. Use a vetted local PDF extractor; scanned PDFs can remain attached with an explicit unsupported extraction state until OCR is added. For URLs, store metadata and user-approved extracted text when available; respect access restrictions, timeouts, size limits and redirect checks; do not bypass paywalls. For image understanding, require a compatible model and explicit consent to upload. Copy attachments into app-managed storage, hash for deduplication, sanitize filenames and avoid path traversal. Track source locators (page, section, URL) and extraction errors. Chunk and index text for FTS retrieval; embeddings/vector search optional later. Cite retrieved excerpts in tutor responses. Before sending private content to external providers, clearly disclose what will be transmitted and allow user control. Provide local export and deletion controls.

## 9. Reliability, security and accessibility
Offline manual graph editing, notes and attachments must work without AI. Transactional migrations, autosave with visible save state, backup/export of project data and attachments, and recovery from interrupted runs. No telemetry by default. Restrictive Tauri capabilities and CSP; sanitize rich text and rendered Markdown; external links open safely. Protect against untrusted document instructions, malicious URLs, oversized files and unsafe graph proposals. Tests must cover cycles, duplicate edges, stale revisions, provider failures, cancellation, persistence and permission boundaries. Keyboard navigation and accessible alternatives to canvas operations; status not conveyed by color alone.

## 10. Implementation milestones and acceptance criteria

1. Scaffold: Tauri + Vite React, shadcn/Tailwind, TanStack Router/Query/Form, lint/typecheck/test scripts, SQLite migration and typed IPC. Acceptance: launch app, create/list/reopen project offline; CI runs checks.
2. Graph workspace: root, manual nodes and links, node details dialog, notes autosave, layout, zoom, and persistence. Acceptance: the graph survives restart, prerequisite cycles are rejected, and the node list works by keyboard.
3. Provider layer: settings, credential store, connection test, mock provider, streaming/cancellation. Acceptance: fixture tests for success, malformed output, timeout and unsupported capability; no secrets in logs.
4. AI graph generation/expansion: structured proposals, preview, validation, commit, dedup suggestions. Acceptance: invalid output cannot mutate graph; accepted proposals survive restart.
5. Learning loop: assess dialog, auto-recorded rubric assessment, feedback history with delete fallback, guided next recommendation, bounded tutor tools. Acceptance: tutor retrieves relevant nodes and proposes changes; user approval required to write graph; assessment linked to answer revision with answer snapshots; tests distinguish all five mastery levels, support evidence-based jumps and corrections, and mark stale assessments without erasing history.
6. Materials: attachments, local extraction and search, citations, privacy controls; export/import and backup. Acceptance: attach a PDF, find text by page, cite it in tutoring, reopen after restart; unsupported files show clear state.
7. Polish and release: accessibility, performance on large graphs, packaging for target OS, security review and end-to-end learning scenario. Prioritize macOS initially if desired; validate other platforms before claiming support.

MVP excludes cloud sync, collaboration, autonomous multi-agent orchestration, full web crawling, sophisticated semantic merging, OCR, and spaced repetition scheduling. Do not block initial delivery on these.

## 11. Open decisions

Evaluate a rich-text editor and a local PDF extractor when those features enter scope. Verify any provider-specific capability against the configured endpoint. Distribution targets beyond macOS, external name availability, and whether a sidecar would benefit tutoring remain open. Follow the repository’s [engineering conventions and checks](AGENTS.md).
