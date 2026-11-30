CREATE TABLE provider_profiles (
    id TEXT PRIMARY KEY NOT NULL,
    singleton INTEGER NOT NULL DEFAULT 1 UNIQUE CHECK (singleton = 1),
    config_json TEXT NOT NULL CHECK (json_valid(config_json)),
    has_api_key INTEGER NOT NULL CHECK (has_api_key IN (0, 1)),
    updated_at TEXT NOT NULL
) STRICT;
