# Revision-linked assessments

Plain-text answers, mastery levels, and the revision at which mastery was last reviewed live on the canonical node. Notes and layout keep their existing storage. Saving a changed answer or editing its question advances the answer revision. An earlier review becomes stale and its recorded mastery level remains visible. Freshness is derived from the recorded review revision and the current answer revision.

An explicit assessment request sends the saved answer and question to the configured provider through the existing structured-generation gateway. Rust validates the five rubric scores and requires an excerpt from the answer for any proposed level above Unexplored. The proposed level and rubric scores are independent. SQLite retains feedback, evidence, model, rubric version, and the assessed revision.

Staging and review each recheck the revision within a write transaction. A review records the learner’s chosen level beside the original proposal and updates the node in the same transaction. Repeating a review of the same assessment with the same level leaves later reviews intact.
