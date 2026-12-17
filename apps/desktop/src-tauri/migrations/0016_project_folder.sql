-- Local preferences and sync baselines stay outside portable project bundles.
CREATE TABLE project_folder (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    directory TEXT NOT NULL
) STRICT;

CREATE TABLE folder_files (
    directory TEXT NOT NULL,
    relative_path TEXT NOT NULL,
    source TEXT NOT NULL,
    sha256 BLOB NOT NULL CHECK (length(sha256) = 32),
    PRIMARY KEY (directory, relative_path)
) STRICT;
