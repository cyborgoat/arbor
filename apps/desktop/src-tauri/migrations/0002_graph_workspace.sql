-- Milestone 2: Graph workspace with nodes, edges, and notes

-- Add notes column to nodes
ALTER TABLE nodes ADD COLUMN notes TEXT;

-- Edges table for graph relationships
CREATE TABLE edges (
    id TEXT PRIMARY KEY NOT NULL,
    from_node_id TEXT NOT NULL REFERENCES nodes (id),
    to_node_id TEXT NOT NULL REFERENCES nodes (id),
    edge_type TEXT NOT NULL CHECK (edge_type IN ('prerequisite', 'related')),
    created_at TEXT NOT NULL,
    UNIQUE (from_node_id, to_node_id, edge_type)
) STRICT;

-- Project edges membership (projects can share edges)
CREATE TABLE project_edges (
    project_id TEXT NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
    edge_id TEXT NOT NULL REFERENCES edges (id),
    PRIMARY KEY (project_id, edge_id)
) STRICT;

CREATE INDEX edges_by_from ON edges (from_node_id);
CREATE INDEX edges_by_to ON edges (to_node_id);
CREATE INDEX project_edges_by_edge ON project_edges (edge_id);
