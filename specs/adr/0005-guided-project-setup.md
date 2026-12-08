# Guided project setup

The project composer defaults to **Create with AI** and offers **Create manually** for offline creation. SQLite creates the project and its root before contacting the provider. The generation screen prompts for provider settings when needed and offers cancellation, retry, and manual continuation. **Recent projects** reopens unfinished guided projects in setup. Completed and manually created projects open directly in the workspace.

The setup generator uses the same provider gateway and proposal validation as graph expansion. SQLite associates its preview with setup so the learner can review it after reopening the app. Approval stores the prerequisite links and the ordered checklist in one transaction. A stale result cannot write after setup has advanced or switched to manual creation.

The checklist points to canonical nodes and uses the existing offline answer autosave. After every kept question has a nonblank answer, **Initialize project** finishes setup, shows a per-question progress list, sequentially assesses each starter answer, then presents an onboarding summary of starter mastery before the learner enters the workspace. Manual continuation with no questions skips that queue.
