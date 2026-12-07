ALTER TABLE projects ADD COLUMN pinned INTEGER NOT NULL DEFAULT 0 CHECK (pinned IN (0, 1));
CREATE INDEX projects_by_pin_and_update ON projects (pinned DESC, updated_at DESC, id);
