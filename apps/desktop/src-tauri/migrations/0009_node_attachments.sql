CREATE TABLE materials (
    id TEXT PRIMARY KEY NOT NULL,
    sha256 BLOB UNIQUE NOT NULL CHECK (length(sha256) = 32),
    mime TEXT NOT NULL,
    bytes BLOB NOT NULL CHECK (length(bytes) BETWEEN 1 AND 10485760)
) STRICT;

CREATE TABLE node_materials (
    node_id TEXT NOT NULL REFERENCES nodes (id) ON DELETE CASCADE,
    material_id TEXT NOT NULL REFERENCES materials (id),
    filename TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (node_id, material_id)
) STRICT;

CREATE INDEX node_materials_by_material ON node_materials (material_id);

CREATE TRIGGER delete_unlinked_material AFTER DELETE ON node_materials
WHEN NOT EXISTS (SELECT 1 FROM node_materials WHERE material_id = old.material_id)
BEGIN
    DELETE FROM materials WHERE id = old.material_id;
END;
