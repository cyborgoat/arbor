# Fused study aids

Arbor keeps one project workspace. There is no Learning versus Assessment project mode. Learners answer in their own words, assessments record mastery, and AI study aids are optional materials that never write mastery.

Study guides are Markdown attachments on canonical nodes, identified by a reserved HTML comment marker (`<!-- arbor-study-guide -->`). Generation uses the configured provider with the node question and optional project goal; the model also supplies a short descriptive title that becomes the `.md` filename (sanitized, uniquified on collision). Guides should be detailed learning aids and may use rich Markdown (tables, code blocks, lists), LaTeX math with `$…$` / `$$…$$` (rendered via KaTeX in the materials viewer—not fenced as code), and Mermaid diagrams when those help explain core logic. The guide body is written through the existing attachment pipeline and must not fill `nodes.answer`.

Study guides appear in Materials as ordinary Markdown attachments once generation finishes. Opening or reading a guide never writes mastery. Generating a guide never calls assessment or mastery sync.

**I don’t know** saves the canonical answer text `I don't know.` and records a local Unexplored assessment (model id `arbor-local`, level 0, empty evidence) without calling the provider. Guided setup treats that assessment as current for the answer revision, so initialize skips provider assessment for those nodes.
