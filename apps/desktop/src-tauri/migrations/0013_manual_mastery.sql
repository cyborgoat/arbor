ALTER TABLE nodes
ADD COLUMN manual_mastery_level INTEGER
CHECK (manual_mastery_level IS NULL OR manual_mastery_level BETWEEN 0 AND 4);

UPDATE nodes
SET
  mastery_level = COALESCE(
    (SELECT a.accepted_level
     FROM assessments a
     WHERE a.node_id = nodes.id
     ORDER BY a.accepted_level DESC, a.created_at DESC, a.rowid DESC
     LIMIT 1),
    0
  ),
  mastery_revision = (
    SELECT a.answer_revision
    FROM assessments a
    WHERE a.node_id = nodes.id
    ORDER BY a.accepted_level DESC, a.created_at DESC, a.rowid DESC
    LIMIT 1
  );
