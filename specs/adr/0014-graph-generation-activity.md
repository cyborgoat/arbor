# 0014. Background generation in the graph

**Status** Accepted

Study guides and graph question requests share the Activity panel and one session history per project. The frontend tracks active requests independently of the dialogs that started them. Closing a dialog or leaving the graph lets work continue. Rust runs independent asynchronous tasks for different project and node pairs. Each task has its own cancellation token and run ID. The registry lock covers only registration, cancellation and removal. The database lock is released before credential and network access. Guided setup reserves its own project. Guides keep their separate limit of one per canonical node.

Closing the main window during generation offers to minimize Arbor. This keeps the webview, event channels and session history alive. Completion toasts identify the question. Explicit quit follows the existing save checks.

A [staged proposal](0003-reviewed-graph-proposals.md) stays available for review in the project and on the target node. Closing the review keeps draft choices in memory. Only explicit acceptance changes the graph. Rust rechecks the graph revision at acceptance. Discarding a review removes the staged proposal, and removing its target cancels outstanding work for that proposal.

## Individual review

The canvas derives temporary cards and dashed links from the same drafts as Activity. They have no project membership, mastery, saved layout or editable edges. Skipping one removes its draft for the session. Skipping the last one discards the staged proposal.

When a user accepts one suggestion with others pending, Rust applies that decision and stages the remaining suggestions at the resulting revision in the same transaction. The accepted suggestion’s UUID identifies the next proposal so retrying a save can return the same pending proposal without adding another node. Batch acceptance still completes the review in one transaction.

## Concurrent approval

This updates the revision handling in [0003](0003-reviewed-graph-proposals.md). When a graph response arrives, Rust checks that its target, question, goal, root status and setup phase still match. It computes duplicate candidates against the latest graph. Guided setup still requires its original revision.

An approval only adds nodes and links. In the same transaction, Rust advances other pending graph previews from the exact revision just approved to the resulting revision. Older previews stay stale. Every approval still checks the revision, live question duplicates, project membership, allowed reuse, duplicate links and cycles. A newly conflicting suggestion may need editing or skipping.

## Session history

History retains up to 20 finished requests per project without guide previews or suggestion drafts. Clearing history leaves active work and pending reviews alone. Quitting ends the session. [Guided setup](0005-guided-project-setup.md) retains its separate resumable flow.
