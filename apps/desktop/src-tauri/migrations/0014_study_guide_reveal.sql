ALTER TABLE nodes ADD COLUMN study_guide_revealed INTEGER NOT NULL DEFAULT 0
    CHECK (study_guide_revealed IN (0, 1));
