use reqwest::header::HeaderValue;
use rusqlite::{OptionalExtension, TransactionBehavior, params};
use time::{OffsetDateTime, format_description::well_known::Rfc3339};
use uuid::Uuid;

use crate::{
    ai::{CredentialStore, StoredCredential},
    search::{
        SaveSearchInput, SearchConfig, SearchError, SearchKind, SearchSettings, validate_search_key,
    },
};

use super::ProjectStore;

fn map_credential_error(error: crate::ai::ProviderError) -> SearchError {
    match error {
        crate::ai::ProviderError::CredentialTooLong => SearchError::CredentialTooLong,
        crate::ai::ProviderError::InvalidKey => SearchError::InvalidKey,
        _ => SearchError::CredentialStore,
    }
}

impl ProjectStore {
    pub(crate) fn search_settings(&self) -> Result<Option<SearchSettings>, SearchError> {
        self.0
            .query_row(
                "SELECT id, kind, base_url, enabled_for_generation, max_results, timeout_seconds,
                        has_api_key, updated_at
                 FROM search_settings
                 LIMIT 1",
                [],
                |row| {
                    let kind: String = row.get(1)?;
                    Ok(SearchSettings {
                        id: row.get(0)?,
                        config: SearchConfig {
                            kind: match kind.as_str() {
                                "tavily" => SearchKind::Tavily,
                                "brave" => SearchKind::Brave,
                                "exa" => SearchKind::Exa,
                                _ => return Err(rusqlite::Error::InvalidQuery),
                            },
                            base_url: row.get(2)?,
                            enabled_for_generation: row.get(3)?,
                            max_results: row.get(4)?,
                            timeout_seconds: row.get(5)?,
                        },
                        has_api_key: row.get(6)?,
                        updated_at: row.get(7)?,
                    })
                },
            )
            .optional()
            .map_err(|_| SearchError::Storage)?
            .map(|mut settings| {
                settings.config = settings.config.validate()?;
                Ok(settings)
            })
            .transpose()
    }

    pub(crate) fn save_search_settings(
        &mut self,
        input: SaveSearchInput,
        credentials: &impl CredentialStore,
    ) -> Result<SearchSettings, SearchError> {
        let config = input.config.validate()?;
        let replacement = input
            .api_key
            .map(|key| {
                let key = validate_search_key(&key)?;
                Ok(StoredCredential {
                    base_url: config.credential_scope(),
                    key,
                })
            })
            .transpose()?;
        if input.remove_api_key && replacement.is_some() {
            return Err(SearchError::InvalidKey);
        }

        let transaction = self
            .0
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(|_| SearchError::Storage)?;

        let existing: Option<(String, bool, String, String)> = transaction
            .query_row(
                "SELECT id, has_api_key, base_url, kind FROM search_settings LIMIT 1",
                [],
                |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?)),
            )
            .optional()
            .map_err(|_| SearchError::Storage)?;

        let (id, had_key, changed_endpoint) = match existing {
            Some((id, has_key, base_url, kind)) => (
                id,
                has_key,
                base_url != config.base_url || kind != config.kind.as_str(),
            ),
            None => (Uuid::new_v4().to_string(), false, false),
        };

        let changes_key = replacement.is_some() || (input.remove_api_key && had_key);
        if had_key && !changes_key && changed_endpoint {
            return Err(SearchError::KeyEndpointChanged);
        }

        let has_api_key = replacement.is_some() || (had_key && !input.remove_api_key);
        let updated_at = OffsetDateTime::now_utc()
            .format(&Rfc3339)
            .map_err(|_| SearchError::Storage)?;
        let kind = config.kind.as_str();

        transaction
            .execute(
                "INSERT INTO search_settings (
                    id, kind, base_url, enabled_for_generation, max_results, timeout_seconds,
                    has_api_key, updated_at
                 ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
                 ON CONFLICT(id) DO UPDATE SET
                    kind = excluded.kind,
                    base_url = excluded.base_url,
                    enabled_for_generation = excluded.enabled_for_generation,
                    max_results = excluded.max_results,
                    timeout_seconds = excluded.timeout_seconds,
                    has_api_key = excluded.has_api_key,
                    updated_at = excluded.updated_at",
                params![
                    id,
                    kind,
                    config.base_url,
                    config.enabled_for_generation,
                    config.max_results,
                    config.timeout_seconds,
                    has_api_key,
                    updated_at,
                ],
            )
            .map_err(|_| SearchError::Storage)?;

        // Keep a single settings row even if a prior interrupted write left extras.
        transaction
            .execute("DELETE FROM search_settings WHERE id != ?1", params![id])
            .map_err(|_| SearchError::Storage)?;

        let previous = if changes_key && had_key {
            credentials.read(&id).map_err(map_credential_error)?
        } else {
            None
        };
        if changes_key {
            credentials
                .write(&id, replacement.as_ref())
                .map_err(map_credential_error)?;
        }
        if transaction.commit().is_err() {
            if changes_key {
                let _ = credentials.write(&id, previous.as_ref());
            }
            return Err(SearchError::Storage);
        }

        Ok(SearchSettings {
            id,
            config,
            has_api_key,
            updated_at,
        })
    }

    pub(crate) fn search_connection(
        &self,
        credentials: &impl CredentialStore,
    ) -> Result<(SearchConfig, HeaderValue), SearchError> {
        let settings = self.search_settings()?.ok_or(SearchError::NotConfigured)?;
        settings.connection(credentials)
    }

    pub(crate) fn generation_search_settings(&self) -> Option<SearchSettings> {
        self.search_settings()
            .ok()
            .flatten()
            .filter(|settings| settings.config.enabled_for_generation && settings.has_api_key)
    }
}

impl SearchSettings {
    pub(crate) fn connection(
        self,
        credentials: &impl CredentialStore,
    ) -> Result<(SearchConfig, HeaderValue), SearchError> {
        if !self.has_api_key {
            return Err(SearchError::CredentialMissing);
        }
        let credential = credentials
            .read(&self.id)
            .map_err(map_credential_error)?
            .ok_or(SearchError::CredentialMissing)?;
        if credential.base_url != self.config.credential_scope() {
            return Err(SearchError::CredentialMissing);
        }
        let authorization = self.config.kind.authorization(&credential.key)?;
        Ok((self.config, authorization))
    }
}

#[cfg(test)]
mod tests {
    use std::{cell::RefCell, collections::HashMap};

    use super::*;
    use crate::ai::ProviderError;
    use crate::search::SearchConfig;

    #[derive(Default)]
    struct FakeKeychain(RefCell<HashMap<String, StoredCredential>>);

    impl CredentialStore for FakeKeychain {
        fn read(&self, account: &str) -> Result<Option<StoredCredential>, ProviderError> {
            Ok(self.0.borrow().get(account).map(|entry| StoredCredential {
                base_url: entry.base_url.clone(),
                key: entry.key.clone(),
            }))
        }

        fn write(
            &self,
            account: &str,
            entry: Option<&StoredCredential>,
        ) -> Result<(), ProviderError> {
            let mut map = self.0.borrow_mut();
            if let Some(entry) = entry {
                map.insert(
                    account.to_owned(),
                    StoredCredential {
                        base_url: entry.base_url.clone(),
                        key: entry.key.clone(),
                    },
                );
            } else {
                map.remove(account);
            }
            Ok(())
        }
    }

    #[test]
    fn persists_search_settings_and_binds_key() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("arbor.sqlite3");
        let credentials = FakeKeychain::default();
        let mut store = ProjectStore::open(&path).unwrap();

        assert!(store.search_settings().unwrap().is_none());
        assert!(store.generation_search_settings().is_none());

        let saved = store
            .save_search_settings(
                SaveSearchInput {
                    config: SearchConfig {
                        enabled_for_generation: true,
                        ..SearchConfig::default()
                    },
                    api_key: Some("tvly-fixture".into()),
                    remove_api_key: false,
                },
                &credentials,
            )
            .unwrap();
        assert!(saved.has_api_key);
        assert!(saved.config.enabled_for_generation);
        assert!(
            !std::fs::read(&path)
                .unwrap()
                .windows(b"tvly-fixture".len())
                .any(|bytes| bytes == b"tvly-fixture")
        );

        let (config, header) = store.search_connection(&credentials).unwrap();
        assert!(config.enabled_for_generation);
        assert!(header.is_sensitive());
        assert!(store.generation_search_settings().is_some());

        let disabled = store
            .save_search_settings(
                SaveSearchInput {
                    config: SearchConfig {
                        enabled_for_generation: false,
                        ..saved.config.clone()
                    },
                    api_key: None,
                    remove_api_key: false,
                },
                &credentials,
            )
            .unwrap();
        assert!(!disabled.config.enabled_for_generation);
        assert!(store.generation_search_settings().is_none());
        assert!(store.search_connection(&credentials).is_ok());
    }

    #[test]
    fn upgrades_tavily_and_requires_a_new_key_even_at_the_same_url() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("old.sqlite3");
        let credentials = FakeKeychain::default();
        let db = rusqlite::Connection::open(&path).unwrap();
        db.execute_batch(include_str!(
            "../../migrations/0015_web_search_settings.sql"
        ))
        .unwrap();
        db.execute_batch("PRAGMA user_version = 17;
            INSERT INTO search_settings VALUES ('old', 'tavily', 'https://proxy.test', 1, 3, 12, 1, 'now');").unwrap();
        drop(db);
        credentials
            .write(
                "old",
                Some(&StoredCredential {
                    base_url: "https://proxy.test".into(),
                    key: "old-key".into(),
                }),
            )
            .unwrap();
        let mut store = ProjectStore::open(&path).unwrap();
        let (config, header) = store.search_connection(&credentials).unwrap();
        assert_eq!(header, "Bearer old-key");
        assert_eq!(config.max_results, 3);
        let changed = |kind, key: Option<&str>| SaveSearchInput {
            config: SearchConfig {
                kind,
                ..config.clone()
            },
            api_key: key.map(str::to_owned),
            remove_api_key: false,
        };
        for kind in [SearchKind::Brave, SearchKind::Exa] {
            assert_eq!(
                store.save_search_settings(changed(kind, None), &credentials),
                Err(SearchError::KeyEndpointChanged)
            );
            store
                .save_search_settings(changed(kind, Some("new-key")), &credentials)
                .unwrap();
            let (saved, header) = store.search_connection(&credentials).unwrap();
            assert_eq!(saved.kind, kind);
            assert_eq!(header, "new-key");
            let mut wrong = store.search_settings().unwrap().unwrap();
            wrong.config.kind = SearchKind::Tavily;
            assert_eq!(
                wrong.connection(&credentials),
                Err(SearchError::CredentialMissing)
            );
        }
    }
}
