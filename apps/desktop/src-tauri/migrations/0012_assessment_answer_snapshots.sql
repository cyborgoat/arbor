ALTER TABLE assessments ADD COLUMN answer_text TEXT NOT NULL DEFAULT '';

UPDATE assessments
SET accepted_level = json_extract(feedback_json, '$.proposedLevel')
WHERE accepted_level IS NULL;
