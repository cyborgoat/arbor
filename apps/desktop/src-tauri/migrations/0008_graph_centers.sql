CREATE TABLE project_graph_centers (
    project_id TEXT PRIMARY KEY NOT NULL,
    node_id TEXT NOT NULL,
    FOREIGN KEY (project_id, node_id) REFERENCES project_nodes (project_id, node_id) ON DELETE CASCADE
) STRICT;
