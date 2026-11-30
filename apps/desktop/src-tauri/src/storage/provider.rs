use reqwest::header::HeaderValue;
use rusqlite::{Connection, OptionalExtension, TransactionBehavior, params};
use time::{OffsetDateTime, format_description::well_known::Rfc3339};
use uuid::Uuid;

use crate::ai::{
    CredentialStore, ProviderConfig, ProviderError, ProviderSettings, SaveProviderInput,
    StoredCredential, bearer_header,
};

use super::ProjectStore;

struct Profile {
    id: String,
    settings: ProviderSettings,
}

fn read_profile(connection: &Connection) -> Result<Option<Profile>, ProviderError> {
    let row: Option<(String, String, bool)> = connection
        .query_row(
            "SELECT id, config_json, has_api_key FROM provider_profiles WHERE singleton = 1",
            [],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
        )
        .optional()
        .map_err(|_| ProviderError::Storage)?;

    row.map(|(id, config, has_api_key)| {
        let config = serde_json::from_str::<ProviderConfig>(&config)
            .map_err(|_| ProviderError::Storage)?
            .validate()?;
        Ok(Profile {
            id,
            settings: ProviderSettings {
                config,
                has_api_key,
            },
        })
    })
    .transpose()
}

impl ProjectStore {
    pub(crate) fn provider_settings(&self) -> Result<Option<ProviderSettings>, ProviderError> {
        Ok(read_profile(&self.0)?.map(|profile| profile.settings))
    }

    pub(crate) fn save_provider_settings(
        &mut self,
        input: SaveProviderInput,
        credentials: &impl CredentialStore,
    ) -> Result<ProviderSettings, ProviderError> {
        let config = input.config.validate()?;
        let replacement = input
            .api_key
            .map(|key| {
                let key = key.trim().to_owned();
                bearer_header(&key)?;
                Ok(StoredCredential {
                    base_url: config.base_url.clone(),
                    key,
                })
            })
            .transpose()?;
        if input.remove_api_key && replacement.is_some() {
            return Err(ProviderError::InvalidKey);
        }

        let transaction = self
            .0
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(|_| ProviderError::Storage)?;
        let current = read_profile(&transaction)?;
        let had_key = current
            .as_ref()
            .is_some_and(|profile| profile.settings.has_api_key);
        let changes_key = replacement.is_some() || (input.remove_api_key && had_key);
        if had_key
            && !changes_key
            && current
                .as_ref()
                .is_some_and(|profile| profile.settings.config.base_url != config.base_url)
        {
            return Err(ProviderError::KeyEndpointChanged);
        }

        let id = current.map_or_else(|| Uuid::new_v4().to_string(), |profile| profile.id);
        let has_api_key = replacement.is_some() || (had_key && !input.remove_api_key);
        let json = serde_json::to_string(&config).map_err(|_| ProviderError::Storage)?;
        let updated_at = OffsetDateTime::now_utc()
            .format(&Rfc3339)
            .map_err(|_| ProviderError::Storage)?;
        transaction
            .execute(
                "INSERT INTO provider_profiles (id, config_json, has_api_key, updated_at)
             VALUES (?1, ?2, ?3, ?4)
             ON CONFLICT (singleton) DO UPDATE SET config_json = excluded.config_json,
                 has_api_key = excluded.has_api_key, updated_at = excluded.updated_at",
                params![id, json, has_api_key, updated_at],
            )
            .map_err(|_| ProviderError::Storage)?;

        let previous = if changes_key && had_key {
            credentials.read(&id)?
        } else {
            None
        };
        if changes_key {
            credentials.write(&id, replacement.as_ref())?;
        }
        if transaction.commit().is_err() {
            if changes_key {
                credentials.write(&id, previous.as_ref())?;
            }
            return Err(ProviderError::Storage);
        }
        Ok(ProviderSettings {
            config,
            has_api_key,
        })
    }

    pub(crate) fn provider_connection(
        &self,
        credentials: &impl CredentialStore,
    ) -> Result<(ProviderConfig, Option<HeaderValue>), ProviderError> {
        let profile = read_profile(&self.0)?.ok_or(ProviderError::NotConfigured)?;
        let ProviderSettings {
            config,
            has_api_key,
        } = profile.settings;
        let authorization = if has_api_key {
            let credential = credentials
                .read(&profile.id)?
                .ok_or(ProviderError::CredentialMissing)?;
            if credential.base_url != config.base_url {
                return Err(ProviderError::CredentialMissing);
            }
            Some(bearer_header(&credential.key)?)
        } else {
            None
        };
        Ok((config, authorization))
    }
}

#[cfg(test)]
mod tests {
    use std::cell::RefCell;

    use super::*;
    use crate::ai::test_config;

    #[derive(Default)]
    struct FakeKeychain(RefCell<Option<(String, StoredCredential)>>);

    impl CredentialStore for FakeKeychain {
        fn read(&self, account: &str) -> Result<Option<StoredCredential>, ProviderError> {
            Ok(self
                .0
                .borrow()
                .as_ref()
                .filter(|(id, _)| id == account)
                .map(|(_, entry)| StoredCredential {
                    base_url: entry.base_url.clone(),
                    key: entry.key.clone(),
                }))
        }

        fn write(
            &self,
            account: &str,
            entry: Option<&StoredCredential>,
        ) -> Result<(), ProviderError> {
            self.0.replace(entry.map(|entry| {
                (
                    account.to_owned(),
                    StoredCredential {
                        base_url: entry.base_url.clone(),
                        key: entry.key.clone(),
                    },
                )
            }));
            Ok(())
        }
    }

    #[test]
    fn persists_settings_and_binds_the_key_to_its_endpoint() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("arbor.sqlite3");
        let credentials = FakeKeychain::default();
        let mut store = ProjectStore::open(&path).unwrap();
        let original = test_config("https://one.example/v1");
        store
            .save_provider_settings(
                SaveProviderInput {
                    config: original.clone(),
                    api_key: Some("fixture-key".into()),
                    remove_api_key: false,
                },
                &credentials,
            )
            .unwrap();
        drop(store);

        assert!(
            !std::fs::read(&path)
                .unwrap()
                .windows(b"fixture-key".len())
                .any(|bytes| bytes == b"fixture-key")
        );
        let mut store = ProjectStore::open(&path).unwrap();
        let settings = store.provider_settings().unwrap().unwrap();
        assert!(settings.has_api_key);
        assert_eq!(settings.config, original);
        assert!(
            store
                .provider_connection(&credentials)
                .unwrap()
                .1
                .unwrap()
                .is_sensitive()
        );

        let changed = test_config("https://two.example/v1");
        assert_eq!(
            store.save_provider_settings(
                SaveProviderInput {
                    config: changed.clone(),
                    api_key: None,
                    remove_api_key: false,
                },
                &credentials
            ),
            Err(ProviderError::KeyEndpointChanged)
        );

        // A key left by an interrupted update must never be sent to the old endpoint.
        credentials.0.borrow_mut().as_mut().unwrap().1.base_url = changed.base_url.clone();
        assert_eq!(
            store.provider_connection(&credentials),
            Err(ProviderError::CredentialMissing)
        );

        let settings = store
            .save_provider_settings(
                SaveProviderInput {
                    config: changed.clone(),
                    api_key: None,
                    remove_api_key: true,
                },
                &credentials,
            )
            .unwrap();
        assert!(!settings.has_api_key);
        assert!(credentials.0.borrow().is_none());
        assert_eq!(
            store.provider_connection(&credentials).unwrap(),
            (changed, None)
        );
    }
}
