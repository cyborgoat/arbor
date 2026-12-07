CREATE TABLE provider_profiles_v2 (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    is_active INTEGER NOT NULL DEFAULT 0 CHECK (is_active IN (0, 1)),
    config_json TEXT NOT NULL CHECK (json_valid(config_json)),
    has_api_key INTEGER NOT NULL CHECK (has_api_key IN (0, 1)),
    updated_at TEXT NOT NULL
) STRICT;

INSERT INTO provider_profiles_v2 (id, name, is_active, config_json, has_api_key, updated_at)
SELECT
    id,
    COALESCE(NULLIF(trim(CAST(json_extract(config_json, '$.model') AS TEXT)), ''), 'Default provider'),
    1,
    config_json,
    has_api_key,
    updated_at
FROM provider_profiles;

DROP TABLE provider_profiles;
ALTER TABLE provider_profiles_v2 RENAME TO provider_profiles;

CREATE UNIQUE INDEX provider_profiles_single_active
    ON provider_profiles (is_active)
    WHERE is_active = 1;
