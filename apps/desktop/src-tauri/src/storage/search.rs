use reqwest::header::HeaderValue;
use rusqlite::{OptionalExtension, TransactionBehavior, params};
use time::{OffsetDateTime, format_description::well_known::Rfc3339};
use uuid::Uuid;

use crate::{
    ai::{CredentialStore, StoredCredential, bearer_header},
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
                                _ => SearchKind::Tavily,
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
                    base_url: config.base_url.clone(),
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

        let existing: Option<(String, bool, String)> = transaction
            .query_row(
                "SELECT id, has_api_key, base_url FROM search_settings LIMIT 1",
                [],
                |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
            )
            .optional()
            .map_err(|_| SearchError::Storage)?;

        let (id, had_key, previous_base_url) = match existing {
            Some((id, has_key, base_url)) => (id, has_key, Some(base_url)),
            None => (Uuid::new_v4().to_string(), false, None),
        };

        let changes_key = replacement.is_some() || (input.remove_api_key && had_key);
        if had_key
            && !changes_key
            && previous_base_url
                .as_ref()
                .is_some_and(|base_url| base_url != &config.base_url)
        {
            return Err(SearchError::KeyEndpointChanged);
        }

        let has_api_key = replacement.is_some() || (had_key && !input.remove_api_key);
        let updated_at = OffsetDateTime::now_utc()
            .format(&Rfc3339)
            .map_err(|_| SearchError::Storage)?;
        let kind = match config.kind {
            SearchKind::Tavily => "tavily",
        };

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
        if !settings.has_api_key {
            return Err(SearchError::CredentialMissing);
        }
        let credential = credentials
            .read(&settings.id)
            .map_err(map_credential_error)?
            .ok_or(SearchError::CredentialMissing)?;
        if credential.base_url != settings.config.base_url {
            return Err(SearchError::CredentialMissing);
        }
        let authorization = bearer_header(&credential.key).map_err(|_| SearchError::InvalidKey)?;
        Ok((settings.config, authorization))
    }

    /// Returns search credentials only when generation use is explicitly enabled.
    pub(crate) fn search_connection_for_generation(
        &self,
        credentials: &impl CredentialStore,
    ) -> Option<(SearchConfig, HeaderValue)> {
        match self.search_connection(credentials) {
            Ok((config, authorization)) if config.enabled_for_generation => {
                Some((config, authorization))
            }
            _ => None,
        }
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
        assert!(
            store
                .search_connection_for_generation(&credentials)
                .is_none()
        );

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
        assert!(
            store
                .search_connection_for_generation(&credentials)
                .is_some()
        );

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
        assert!(
            store
                .search_connection_for_generation(&credentials)
                .is_none()
        );
        assert!(store.search_connection(&credentials).is_ok());
    }
}
