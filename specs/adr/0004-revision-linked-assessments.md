# Revision-linked assessments

Plain-text answers, mastery levels, and the revision at which mastery was last recorded live on the canonical node. Notes and layout keep their existing storage. Saving a changed answer or editing its question advances the answer revision. An earlier assessment becomes stale and its recorded mastery level remains visible until a newer assessment or a delete recalculates it. Freshness is derived from the recorded mastery revision and the current answer revision.

An explicit assessment request sends the saved answer and question to the configured provider through the existing structured-generation gateway. Rust validates the five rubric scores and requires an excerpt from the answer for any proposed level above Unexplored. The proposed level and rubric scores are independent. SQLite retains feedback, evidence, model, rubric version, the assessed revision, and a snapshot of the answer text at assessment time.

Assessment commits in one write transaction: the model’s proposed level is recorded as the accepted mastery, the answer snapshot is stored, and the node’s mastery fields update after a revision recheck. Learners can delete any assessment later; mastery then falls back to the newest remaining assessment, or Unexplored when none remain. Repeating assessment for a revised answer appends another history entry so progress is visible over time.
