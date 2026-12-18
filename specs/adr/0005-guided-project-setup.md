# Guided project setup

The project composer defaults to **Create with AI** and offers **Create manually** for offline creation. SQLite creates the project and its root before contacting the provider. The generation screen prompts for provider settings when needed and offers cancellation, retry, and manual continuation. **Recent projects** reopens unfinished guided projects in setup. Completed and manually created projects open directly in the workspace.

The setup generator uses the same provider gateway and proposal validation as graph expansion. SQLite associates its preview with setup so the learner can review it after reopening the app. Approval stores the prerequisite links and the ordered checklist in one transaction. A stale result cannot write after setup has advanced or switched to manual creation.

The checklist points to canonical nodes and uses the existing offline answer autosave. The answer field stays editable while saves run in order. Navigation and initialization wait for saves to finish.

After every kept question has a nonblank answer, **Initialize project** finishes setup and shows per-question progress. Up to three confirmed assessments run concurrently to limit bursts against the provider. Each checks its approved revision before sending. Rust allows one assessment per canonical node and supports independent cancellation. The summary preserves checklist order even when results finish out of order. Manual continuation with no questions skips that queue.
