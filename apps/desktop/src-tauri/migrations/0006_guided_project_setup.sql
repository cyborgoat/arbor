ALTER TABLE projects ADD COLUMN setup_pending INTEGER NOT NULL DEFAULT 0 CHECK (setup_pending IN (0, 1));
ALTER TABLE graph_proposals ADD COLUMN for_setup INTEGER NOT NULL DEFAULT 0 CHECK (for_setup IN (0, 1));

CREATE TABLE project_setup_questions (
    project_id TEXT NOT NULL,
    node_id TEXT NOT NULL,
    position INTEGER NOT NULL,
    PRIMARY KEY (project_id, position),
    UNIQUE (project_id, node_id),
    FOREIGN KEY (project_id, node_id) REFERENCES project_nodes (project_id, node_id)
) STRICT;
