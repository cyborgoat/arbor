CREATE TABLE nodes (
    id TEXT PRIMARY KEY NOT NULL,
    question TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
) STRICT;

CREATE TABLE projects (
    id TEXT PRIMARY KEY NOT NULL,
    title TEXT NOT NULL,
    goal TEXT,
    root_node_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (id, root_node_id) REFERENCES project_nodes (project_id, node_id)
        DEFERRABLE INITIALLY DEFERRED
) STRICT;

CREATE TABLE project_nodes (
    project_id TEXT NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
    node_id TEXT NOT NULL REFERENCES nodes (id),
    canvas_x REAL NOT NULL DEFAULT 0,
    canvas_y REAL NOT NULL DEFAULT 0,
    PRIMARY KEY (project_id, node_id)
) STRICT;

CREATE INDEX projects_by_update ON projects (updated_at DESC, id);
CREATE INDEX project_nodes_by_node ON project_nodes (node_id);
