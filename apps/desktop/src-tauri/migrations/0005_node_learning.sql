ALTER TABLE nodes ADD COLUMN answer TEXT NOT NULL DEFAULT '';
ALTER TABLE nodes ADD COLUMN answer_revision INTEGER NOT NULL DEFAULT 0;
ALTER TABLE nodes ADD COLUMN mastery_level INTEGER NOT NULL DEFAULT 0 CHECK (mastery_level BETWEEN 0 AND 4);
ALTER TABLE nodes ADD COLUMN mastery_revision INTEGER;

CREATE TABLE assessments (
    id TEXT PRIMARY KEY NOT NULL,
    node_id TEXT NOT NULL REFERENCES nodes (id) ON DELETE CASCADE,
    answer_revision INTEGER NOT NULL,
    model TEXT NOT NULL,
    rubric_version INTEGER NOT NULL,
    feedback_json TEXT NOT NULL,
    accepted_level INTEGER CHECK (accepted_level BETWEEN 0 AND 4),
    created_at TEXT NOT NULL
) STRICT;

CREATE INDEX assessments_by_node ON assessments (node_id, created_at DESC);

CREATE TRIGGER learning_revision_on_question_edit
AFTER UPDATE OF question ON nodes
WHEN OLD.question <> NEW.question
BEGIN
    UPDATE nodes SET answer_revision = answer_revision + 1 WHERE id = NEW.id;
END;
