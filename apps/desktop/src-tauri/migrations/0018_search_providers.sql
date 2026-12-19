ALTER TABLE search_settings RENAME TO old_search_settings;

CREATE TABLE search_settings (
    id TEXT PRIMARY KEY NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('tavily', 'brave', 'exa')),
    base_url TEXT NOT NULL,
    enabled_for_generation INTEGER NOT NULL DEFAULT 0 CHECK (enabled_for_generation IN (0, 1)),
    max_results INTEGER NOT NULL DEFAULT 5 CHECK (max_results BETWEEN 1 AND 10),
    timeout_seconds INTEGER NOT NULL DEFAULT 20 CHECK (timeout_seconds BETWEEN 1 AND 60),
    has_api_key INTEGER NOT NULL DEFAULT 0 CHECK (has_api_key IN (0, 1)),
    updated_at TEXT NOT NULL
) STRICT;

INSERT INTO search_settings (
    id, kind, base_url, enabled_for_generation, max_results, timeout_seconds, has_api_key, updated_at
)
SELECT id, kind, base_url, enabled_for_generation, max_results, timeout_seconds, has_api_key, updated_at
FROM old_search_settings;

DROP TABLE old_search_settings;
