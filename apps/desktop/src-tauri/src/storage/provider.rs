use reqwest::header::HeaderValue;
use rusqlite::{Connection, OptionalExtension, Row, TransactionBehavior, params};
use time::{OffsetDateTime, format_description::well_known::Rfc3339};
use uuid::Uuid;

use crate::ai::{
    CredentialStore, ProviderConfig, ProviderError, ProviderSettings, SaveProviderInput,
    StoredCredential, bearer_header, validate_profile_name,
};

use super::ProjectStore;

fn parse_profile_row(row: &Row<'_>) -> Result<ProviderSettings, rusqlite::Error> {
    Ok(ProviderSettings {
        id: row.get(0)?,
        name: row.get(1)?,
        is_active: row.get(2)?,
        config: ProviderConfig {
            base_url: String::new(),
            model: String::new(),
            context_tokens: None,
            output_tokens: 0,
            timeout_seconds: 0,
            temperature: None,
            streaming: false,
            structured_output: false,
            tool_calling: false,
        },
        has_api_key: row.get(4)?,
        updated_at: row.get(5)?,
    })
}

fn read_profile_with_json(
    connection: &Connection,
    sql: &str,
    params: &[&dyn rusqlite::ToSql],
) -> Result<Option<ProviderSettings>, ProviderError> {
    let row: Option<(ProviderSettings, String)> = connection
        .query_row(sql, params, |row| {
            let profile = parse_profile_row(row)?;
            let config_json: String = row.get(3)?;
            Ok((profile, config_json))
        })
        .optional()
        .map_err(|_| ProviderError::Storage)?;

    row.map(|(mut profile, config_json)| {
        profile.config = serde_json::from_str::<ProviderConfig>(&config_json)
            .map_err(|_| ProviderError::Storage)?
            .validate()?;
        Ok(profile)
    })
    .transpose()
}

fn read_active_profile(connection: &Connection) -> Result<Option<ProviderSettings>, ProviderError> {
    if let Some(active) = read_profile_with_json(
        connection,
        "SELECT id, name, is_active, config_json, has_api_key, updated_at
         FROM provider_profiles
         WHERE is_active = 1
         LIMIT 1",
        &[],
    )? {
        return Ok(Some(active));
    }
    read_profile_with_json(
        connection,
        "SELECT id, name, is_active, config_json, has_api_key, updated_at
         FROM provider_profiles
         ORDER BY updated_at DESC
         LIMIT 1",
        &[],
    )
}

fn read_profile_by_id(
    connection: &Connection,
    profile_id: &str,
) -> Result<Option<ProviderSettings>, ProviderError> {
    read_profile_with_json(
        connection,
        "SELECT id, name, is_active, config_json, has_api_key, updated_at
         FROM provider_profiles
         WHERE id = ?1",
        params![profile_id],
    )
}

impl ProjectStore {
    pub(crate) fn provider_settings(&self) -> Result<Option<ProviderSettings>, ProviderError> {
        read_active_profile(&self.0)
    }

    pub(crate) fn list_provider_profiles(&self) -> Result<Vec<ProviderSettings>, ProviderError> {
        let mut statement = self
            .0
            .prepare(
                "SELECT id, name, is_active, config_json, has_api_key, updated_at
                 FROM provider_profiles
                 ORDER BY is_active DESC, updated_at DESC, name ASC",
            )
            .map_err(|_| ProviderError::Storage)?;
        let rows = statement
            .query_map([], |row| {
                let profile = parse_profile_row(row)?;
                let config_json: String = row.get(3)?;
                Ok((profile, config_json))
            })
            .map_err(|_| ProviderError::Storage)?;

        let mut profiles = Vec::new();
        for entry in rows {
            let (mut profile, config_json) = entry.map_err(|_| ProviderError::Storage)?;
            profile.config = serde_json::from_str::<ProviderConfig>(&config_json)
                .map_err(|_| ProviderError::Storage)?
                .validate()?;
            profiles.push(profile);
        }
        Ok(profiles)
    }

    pub(crate) fn save_provider_settings(
        &mut self,
        input: SaveProviderInput,
        credentials: &impl CredentialStore,
    ) -> Result<ProviderSettings, ProviderError> {
        let name = validate_profile_name(&input.name)?;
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

        let existing = match input.id.as_deref() {
            Some(id) => Some(read_profile_by_id(&transaction, id)?.ok_or(ProviderError::NotFound)?),
            None => None,
        };

        let had_key = existing.as_ref().is_some_and(|profile| profile.has_api_key);
        let changes_key = replacement.is_some() || (input.remove_api_key && had_key);
        if had_key
            && !changes_key
            && existing
                .as_ref()
                .is_some_and(|profile| profile.config.base_url != config.base_url)
        {
            return Err(ProviderError::KeyEndpointChanged);
        }

        let any_active: bool = transaction
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM provider_profiles WHERE is_active = 1)",
                [],
                |row| row.get(0),
            )
            .map_err(|_| ProviderError::Storage)?;

        let id = existing
            .as_ref()
            .map_or_else(|| Uuid::new_v4().to_string(), |profile| profile.id.clone());
        let is_active =
            input.activate || !any_active || existing.as_ref().is_some_and(|p| p.is_active);
        let has_api_key = replacement.is_some() || (had_key && !input.remove_api_key);
        let json = serde_json::to_string(&config).map_err(|_| ProviderError::Storage)?;
        let updated_at = OffsetDateTime::now_utc()
            .format(&Rfc3339)
            .map_err(|_| ProviderError::Storage)?;

        if is_active {
            transaction
                .execute(
                    "UPDATE provider_profiles SET is_active = 0 WHERE is_active = 1 AND id != ?1",
                    params![id],
                )
                .map_err(|_| ProviderError::Storage)?;
        }

        if existing.is_some() {
            transaction
                .execute(
                    "UPDATE provider_profiles
                     SET name = ?2, is_active = ?3, config_json = ?4, has_api_key = ?5, updated_at = ?6
                     WHERE id = ?1",
                    params![id, name, is_active, json, has_api_key, updated_at],
                )
                .map_err(|_| ProviderError::Storage)?;
        } else {
            transaction
                .execute(
                    "INSERT INTO provider_profiles (id, name, is_active, config_json, has_api_key, updated_at)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
                    params![id, name, is_active, json, has_api_key, updated_at],
                )
                .map_err(|_| ProviderError::Storage)?;
        }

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
            id,
            name,
            is_active,
            config,
            has_api_key,
            updated_at,
        })
    }

    pub(crate) fn activate_provider_profile(
        &mut self,
        profile_id: &str,
    ) -> Result<ProviderSettings, ProviderError> {
        let transaction = self
            .0
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(|_| ProviderError::Storage)?;
        let mut profile =
            read_profile_by_id(&transaction, profile_id)?.ok_or(ProviderError::NotFound)?;

        transaction
            .execute(
                "UPDATE provider_profiles SET is_active = 0 WHERE is_active = 1 AND id != ?1",
                params![profile.id],
            )
            .map_err(|_| ProviderError::Storage)?;
        transaction
            .execute(
                "UPDATE provider_profiles SET is_active = 1 WHERE id = ?1",
                params![profile.id],
            )
            .map_err(|_| ProviderError::Storage)?;
        transaction.commit().map_err(|_| ProviderError::Storage)?;

        profile.is_active = true;
        Ok(profile)
    }

    pub(crate) fn delete_provider_profile(
        &mut self,
        profile_id: &str,
        credentials: &impl CredentialStore,
    ) -> Result<(), ProviderError> {
        let transaction = self
            .0
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(|_| ProviderError::Storage)?;
        let target =
            read_profile_by_id(&transaction, profile_id)?.ok_or(ProviderError::NotFound)?;

        transaction
            .execute(
                "DELETE FROM provider_profiles WHERE id = ?1",
                params![target.id],
            )
            .map_err(|_| ProviderError::Storage)?;

        if target.is_active {
            let next_id: Option<String> = transaction
                .query_row(
                    "SELECT id FROM provider_profiles ORDER BY updated_at DESC LIMIT 1",
                    [],
                    |row| row.get(0),
                )
                .optional()
                .map_err(|_| ProviderError::Storage)?;
            if let Some(next_id) = next_id {
                transaction
                    .execute(
                        "UPDATE provider_profiles SET is_active = 1 WHERE id = ?1",
                        params![next_id],
                    )
                    .map_err(|_| ProviderError::Storage)?;
            }
        }

        let previous = if target.has_api_key {
            credentials.read(&target.id)?
        } else {
            None
        };
        if target.has_api_key {
            credentials.write(&target.id, None)?;
        }
        if transaction.commit().is_err() {
            if target.has_api_key {
                credentials.write(&target.id, previous.as_ref())?;
            }
            return Err(ProviderError::Storage);
        }
        Ok(())
    }

    pub(crate) fn provider_connection(
        &self,
        credentials: &impl CredentialStore,
    ) -> Result<(ProviderConfig, Option<HeaderValue>), ProviderError> {
        let profile = read_active_profile(&self.0)?.ok_or(ProviderError::NotConfigured)?;
        self.connection_for_profile(profile, credentials)
    }

    pub(crate) fn provider_connection_for_id(
        &self,
        profile_id: &str,
        credentials: &impl CredentialStore,
    ) -> Result<(ProviderConfig, Option<HeaderValue>), ProviderError> {
        let profile = read_profile_by_id(&self.0, profile_id)?.ok_or(ProviderError::NotFound)?;
        self.connection_for_profile(profile, credentials)
    }

    fn connection_for_profile(
        &self,
        profile: ProviderSettings,
        credentials: &impl CredentialStore,
    ) -> Result<(ProviderConfig, Option<HeaderValue>), ProviderError> {
        let ProviderSettings {
            id,
            config,
            has_api_key,
            ..
        } = profile;
        let authorization = if has_api_key {
            let credential = credentials
                .read(&id)?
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
    use std::{cell::RefCell, collections::HashMap};

    use super::*;
    use crate::ai::test_config;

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
    fn persists_settings_and_binds_the_key_to_its_endpoint() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("arbor.sqlite3");
        let credentials = FakeKeychain::default();
        let mut store = ProjectStore::open(&path).unwrap();
        let original = test_config("https://one.example/v1");
        let saved = store
            .save_provider_settings(
                SaveProviderInput {
                    id: None,
                    name: "Primary".into(),
                    activate: true,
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
        assert_eq!(settings.id, saved.id);
        assert_eq!(settings.name, "Primary");
        assert!(settings.is_active);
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
                    id: Some(saved.id.clone()),
                    name: "Primary".into(),
                    activate: true,
                    config: changed.clone(),
                    api_key: None,
                    remove_api_key: false,
                },
                &credentials
            ),
            Err(ProviderError::KeyEndpointChanged)
        );

        // A key left by an interrupted update must never be sent to the old endpoint.
        credentials
            .0
            .borrow_mut()
            .get_mut(&saved.id)
            .unwrap()
            .base_url = changed.base_url.clone();
        assert_eq!(
            store.provider_connection(&credentials),
            Err(ProviderError::CredentialMissing)
        );

        let settings = store
            .save_provider_settings(
                SaveProviderInput {
                    id: Some(saved.id.clone()),
                    name: "Primary".into(),
                    activate: true,
                    config: changed.clone(),
                    api_key: None,
                    remove_api_key: true,
                },
                &credentials,
            )
            .unwrap();
        assert!(!settings.has_api_key);
        assert!(credentials.0.borrow().is_empty());
        assert_eq!(
            store.provider_connection(&credentials).unwrap(),
            (changed, None)
        );
    }

    #[test]
    fn manages_multiple_profiles_switching_and_deletion() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("arbor.sqlite3");
        let credentials = FakeKeychain::default();
        let mut store = ProjectStore::open(&path).unwrap();

        let first = store
            .save_provider_settings(
                SaveProviderInput {
                    id: None,
                    name: "Local Ollama".into(),
                    activate: true,
                    config: test_config("http://localhost:11434/v1"),
                    api_key: None,
                    remove_api_key: false,
                },
                &credentials,
            )
            .unwrap();
        assert!(first.is_active);

        let second = store
            .save_provider_settings(
                SaveProviderInput {
                    id: None,
                    name: "Cloud OpenAI".into(),
                    activate: false,
                    config: test_config("https://api.openai.com/v1"),
                    api_key: Some("secret-two".into()),
                    remove_api_key: false,
                },
                &credentials,
            )
            .unwrap();
        assert!(!second.is_active);
        assert_eq!(store.list_provider_profiles().unwrap().len(), 2);
        assert_eq!(store.provider_settings().unwrap().unwrap().id, first.id);

        let activated = store.activate_provider_profile(&second.id).unwrap();
        assert!(activated.is_active);
        assert_eq!(store.provider_settings().unwrap().unwrap().id, second.id);

        // Deleting the active profile promotes the remaining one and deletes its key.
        store
            .delete_provider_profile(&second.id, &credentials)
            .unwrap();
        assert!(credentials.0.borrow().is_empty());
        let remaining = store.list_provider_profiles().unwrap();
        assert_eq!(remaining.len(), 1);
        assert_eq!(remaining[0].id, first.id);
        assert!(remaining[0].is_active);
    }
}
