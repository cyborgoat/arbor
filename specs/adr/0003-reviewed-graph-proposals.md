# 0003. Reviewed graph proposals

**Status** Accepted

Generate and expand both propose direct prerequisites for one existing node. The root request asks for four to six questions. Expansion asks for two to four. In the graph workspace, **Generate** sends the selected question and project goal to the configured provider. Guided setup uses the same request for the project topic after provider configuration is available. Rust builds the prompt and assigns every proposal and suggestion identifier. Provider output supplies question text and rationale. The provider gateway uses JSON Schema when supported and validates the decoded response locally in either mode. [Guided project setup](0005-guided-project-setup.md)

SQLite stages the proposal with its project, target, model, and graph revision. Graph membership, links, question text, and prompt context advance that revision. Notes and canvas positions can still change while a preview is open. Acceptance checks the revision and proposal decisions in an immediate transaction. It creates or reuses prerequisite nodes, records the accepted count, and commits the graph changes together. Retrying acceptance for the same proposal returns the recorded count.

Duplicate detection stays on-device. Exact normalized matches take priority. SQLite FTS5 supplies up to three lexical candidates from the current project. The preview offers explicit reuse where the selected link is valid. The acceptance transaction rechecks membership and cycles using the manual graph rules.

[SQLite FTS5](https://www.sqlite.org/fts5.html) · [Structured model outputs](https://developers.openai.com/api/docs/guides/structured-outputs)
