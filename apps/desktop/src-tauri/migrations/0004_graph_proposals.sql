ALTER TABLE projects ADD COLUMN graph_revision INTEGER NOT NULL DEFAULT 0;

CREATE TABLE graph_proposals (
    id TEXT PRIMARY KEY NOT NULL,
    project_id TEXT NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
    target_node_id TEXT NOT NULL,
    base_revision INTEGER NOT NULL,
    model TEXT NOT NULL,
    suggestions_json TEXT NOT NULL CHECK (json_valid(suggestions_json)),
    created_at TEXT NOT NULL,
    accepted_count INTEGER CHECK (accepted_count BETWEEN 1 AND 6)
) STRICT;

CREATE INDEX graph_proposals_by_target ON graph_proposals (project_id, target_node_id);

CREATE TRIGGER graph_membership_added AFTER INSERT ON project_nodes BEGIN
    UPDATE projects SET graph_revision = graph_revision + 1 WHERE id = NEW.project_id;
END;

CREATE TRIGGER graph_membership_removed AFTER DELETE ON project_nodes BEGIN
    UPDATE projects SET graph_revision = graph_revision + 1 WHERE id = OLD.project_id;
END;

CREATE TRIGGER graph_edge_added AFTER INSERT ON project_edges BEGIN
    UPDATE projects SET graph_revision = graph_revision + 1 WHERE id = NEW.project_id;
END;

CREATE TRIGGER graph_edge_removed AFTER DELETE ON project_edges BEGIN
    UPDATE projects SET graph_revision = graph_revision + 1 WHERE id = OLD.project_id;
END;

CREATE TRIGGER proposal_context_changed AFTER UPDATE OF goal, root_node_id ON projects
WHEN OLD.goal IS NOT NEW.goal OR OLD.root_node_id != NEW.root_node_id BEGIN
    UPDATE projects SET graph_revision = graph_revision + 1 WHERE id = NEW.id;
END;

CREATE VIRTUAL TABLE node_questions USING fts5(question, content='nodes', content_rowid='rowid');
INSERT INTO node_questions(node_questions) VALUES ('rebuild');

CREATE TRIGGER question_inserted AFTER INSERT ON nodes BEGIN
    INSERT INTO node_questions(rowid, question) VALUES (NEW.rowid, NEW.question);
END;

CREATE TRIGGER question_deleted AFTER DELETE ON nodes BEGIN
    INSERT INTO node_questions(node_questions, rowid, question) VALUES ('delete', OLD.rowid, OLD.question);
END;

CREATE TRIGGER question_changed AFTER UPDATE OF question ON nodes WHEN OLD.question != NEW.question BEGIN
    INSERT INTO node_questions(node_questions, rowid, question) VALUES ('delete', OLD.rowid, OLD.question);
    INSERT INTO node_questions(rowid, question) VALUES (NEW.rowid, NEW.question);
    UPDATE projects SET graph_revision = graph_revision + 1
    WHERE id IN (SELECT project_id FROM project_nodes WHERE node_id = NEW.id);
END;
