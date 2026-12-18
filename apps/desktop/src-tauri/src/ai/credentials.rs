use serde::{Deserialize, Serialize};

use super::ProviderError;

#[derive(Deserialize, Serialize)]
pub(crate) struct StoredCredential {
    pub base_url: String,
    pub key: String,
}

pub(crate) trait CredentialStore {
    fn read(&self, account: &str) -> Result<Option<StoredCredential>, ProviderError>;
    fn write(
        &self,
        account: &str,
        credential: Option<&StoredCredential>,
    ) -> Result<(), ProviderError>;
}

pub(crate) struct Keychain;

#[cfg(target_os = "macos")]
impl CredentialStore for Keychain {
    fn read(&self, account: &str) -> Result<Option<StoredCredential>, ProviderError> {
        use security_framework::passwords::get_generic_password;

        match get_generic_password(SERVICE, account) {
            Ok(data) => serde_json::from_slice(&data)
                .map(Some)
                .map_err(|_| ProviderError::CredentialStore),
            Err(error) if error.code() == ITEM_NOT_FOUND => Ok(None),
            Err(_) => Err(ProviderError::CredentialStore),
        }
    }

    fn write(
        &self,
        account: &str,
        credential: Option<&StoredCredential>,
    ) -> Result<(), ProviderError> {
        use security_framework::passwords::{delete_generic_password, set_generic_password};

        if let Some(credential) = credential {
            let bytes =
                serde_json::to_vec(credential).map_err(|_| ProviderError::CredentialStore)?;
            return set_generic_password(SERVICE, account, &bytes)
                .map_err(|_| ProviderError::CredentialStore);
        }

        match delete_generic_password(SERVICE, account) {
            Ok(()) => Ok(()),
            Err(error) if error.code() == ITEM_NOT_FOUND => Ok(()),
            Err(_) => Err(ProviderError::CredentialStore),
        }
    }
}

#[cfg(any(target_os = "macos", windows))]
const SERVICE: &str = "app.arbor-learning.desktop.provider";
#[cfg(target_os = "macos")]
const ITEM_NOT_FOUND: i32 = -25300;

#[cfg(windows)]
mod windows;

#[cfg(not(any(target_os = "macos", windows)))]
impl CredentialStore for Keychain {
    fn read(&self, _: &str) -> Result<Option<StoredCredential>, ProviderError> {
        Err(ProviderError::CredentialStore)
    }

    fn write(&self, _: &str, _: Option<&StoredCredential>) -> Result<(), ProviderError> {
        Err(ProviderError::CredentialStore)
    }
}
