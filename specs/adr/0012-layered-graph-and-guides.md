# Layered graph and on-demand study guides

## Layout

This supersedes the radial placement in [0006](0006-project-graph-arrangement.md) and [0007](0007-graph-centers-and-node-attachments.md). A bundled worker uses ELK to arrange prerequisites to the right of their dependents after starter question approval, on Arrange, and when changing the center. The graph expands from left to right, with arrows pointing back toward the questions each prerequisite unlocks. Related links stay outside the ranking calculation. The center remains the origin for coordinates and the reference for branch filters. The viewport fits the visible cards.

Rust saves positions and prerequisite routes together using the existing optimistic checks. New prerequisites take free slots to the right of the target until arrangement completes. Reopening a project reads saved coordinates, including older vertical and radial layouts. No data migration is required.

The graph workspace also runs the worker after changes to node membership or links, including individual and batch approvals. Changes during a save are grouped into one follow-up arrangement using the latest graph and its current center. The viewport fits after the layout is saved. Manual moves, draft previews, learning updates and layout saves do not trigger arrangement. React Flow draws rounded orthogonal prerequisite paths while saved routes are unavailable.

## Guides

Only explicit learner requests start study guides. The toolbar picker and node dialog share per-node progress. Rust reserves the canonical node for the lifetime of the request, so the same question shared across projects cannot start two requests. Each run has an independent cancellation token. Different nodes can contact the provider concurrently. An existing guide takes precedence if one arrives while generation is underway. [Study guide storage and mastery](0009-fused-study-aids.md) remain unchanged.

The provider and optional search credentials are read outside the database lock. Guide generation allows up to five seconds for optional web results and uses the [provider gateway’s generation timeouts](0002-native-provider-gateway.md). With streaming enabled, Arbor shows the opening paragraph as a plain-text preview while the same request completes. Only the validated full response becomes a file. A retry clears the preview. Providers that reject streaming can return the entire guide in one response.

## Request confirmation

Each generation, assessment, and connection test requires approval in the UI. The confirmation describes the data sent, including optional web search. A starter project can be created locally before the learner approves generation. During initialization, Arbor waits for pending saves and asks once for the batch of outstanding answers. It checks the approved revisions again before sending them. Changed answers require a fresh assessment. Graph proposals still require a separate review before they can modify the graph.
