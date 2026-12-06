CREATE TABLE project_layout_routes (
    project_id TEXT PRIMARY KEY NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
    routes_json TEXT NOT NULL
) STRICT;

-- An arranged path depends on every node position and the prerequisite links.
CREATE TRIGGER layout_routes_after_node_insert AFTER INSERT ON project_nodes
BEGIN
    DELETE FROM project_layout_routes WHERE project_id = new.project_id;
END;

CREATE TRIGGER layout_routes_after_node_delete AFTER DELETE ON project_nodes
BEGIN
    DELETE FROM project_layout_routes WHERE project_id = old.project_id;
END;

CREATE TRIGGER layout_routes_after_node_move AFTER UPDATE OF canvas_x, canvas_y ON project_nodes
WHEN old.canvas_x <> new.canvas_x OR old.canvas_y <> new.canvas_y
BEGIN
    DELETE FROM project_layout_routes WHERE project_id = new.project_id;
END;

CREATE TRIGGER layout_routes_after_prerequisite_insert AFTER INSERT ON project_edges
WHEN EXISTS (SELECT 1 FROM edges WHERE id = new.edge_id AND edge_type = 'prerequisite')
BEGIN
    DELETE FROM project_layout_routes WHERE project_id = new.project_id;
END;

CREATE TRIGGER layout_routes_after_prerequisite_delete AFTER DELETE ON project_edges
WHEN EXISTS (SELECT 1 FROM edges WHERE id = old.edge_id AND edge_type = 'prerequisite')
BEGIN
    DELETE FROM project_layout_routes WHERE project_id = old.project_id;
END;
