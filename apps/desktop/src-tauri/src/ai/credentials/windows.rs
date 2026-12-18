use windows_sys::Win32::{
    Foundation::{ERROR_NOT_FOUND, GetLastError},
    Security::Credentials::{
        CRED_MAX_CREDENTIAL_BLOB_SIZE, CRED_PERSIST_LOCAL_MACHINE, CRED_TYPE_GENERIC, CREDENTIALW,
        CredDeleteW, CredFree, CredReadW, CredWriteW,
    },
};

use super::{CredentialStore, Keychain, ProviderError, SERVICE, StoredCredential};

fn target_name(account: &str) -> Vec<u16> {
    format!("{SERVICE}:{account}\0").encode_utf16().collect()
}

impl CredentialStore for Keychain {
    fn read(&self, account: &str) -> Result<Option<StoredCredential>, ProviderError> {
        let target = target_name(account);
        let mut entry = std::ptr::null_mut();
        // SAFETY: target is null-terminated and entry receives an allocation owned by CredFree.
        if unsafe { CredReadW(target.as_ptr(), CRED_TYPE_GENERIC, 0, &mut entry) } == 0 {
            return match unsafe { GetLastError() } {
                ERROR_NOT_FOUND => Ok(None),
                _ => Err(ProviderError::CredentialStore),
            };
        }

        // SAFETY: CredReadW succeeded. The blob belongs to entry and stays valid until CredFree.
        let result = unsafe {
            let blob = (*entry).CredentialBlob;
            let len = (*entry).CredentialBlobSize as usize;
            if blob.is_null() || len == 0 {
                Err(ProviderError::CredentialStore)
            } else {
                serde_json::from_slice(std::slice::from_raw_parts(blob, len))
                    .map(Some)
                    .map_err(|_| ProviderError::CredentialStore)
            }
        };
        unsafe { CredFree(entry.cast()) };
        result
    }

    fn write(
        &self,
        account: &str,
        credential: Option<&StoredCredential>,
    ) -> Result<(), ProviderError> {
        let mut target = target_name(account);
        let Some(credential) = credential else {
            // SAFETY: target is null-terminated and lives through the call.
            if unsafe { CredDeleteW(target.as_ptr(), CRED_TYPE_GENERIC, 0) } == 0
                && unsafe { GetLastError() } != ERROR_NOT_FOUND
            {
                return Err(ProviderError::CredentialStore);
            }
            return Ok(());
        };

        let mut bytes =
            serde_json::to_vec(credential).map_err(|_| ProviderError::CredentialStore)?;
        if bytes.len() > CRED_MAX_CREDENTIAL_BLOB_SIZE as usize {
            return Err(ProviderError::CredentialTooLong);
        }
        let entry = CREDENTIALW {
            Type: CRED_TYPE_GENERIC,
            TargetName: target.as_mut_ptr(),
            CredentialBlobSize: bytes.len() as u32,
            CredentialBlob: bytes.as_mut_ptr(),
            Persist: CRED_PERSIST_LOCAL_MACHINE,
            ..Default::default()
        };
        // SAFETY: both buffers remain live for this synchronous call.
        if unsafe { CredWriteW(&entry, 0) } == 0 {
            return Err(ProviderError::CredentialStore);
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn windows_credential_round_trip() {
        let account = format!("test-{}", uuid::Uuid::new_v4());
        assert!(Keychain.read(&account).unwrap().is_none());
        let mut credential = StoredCredential {
            base_url: "http://192.168.1.10:8000/v1".into(),
            key: "fixture-key".into(),
        };
        for key in ["fixture-key", "replacement"] {
            credential.key = key.into();
            Keychain.write(&account, Some(&credential)).unwrap();
            let saved = Keychain.read(&account).unwrap().unwrap();
            assert_eq!(saved.base_url, credential.base_url);
            assert_eq!(saved.key, key);
        }
        credential.key = "x".repeat(CRED_MAX_CREDENTIAL_BLOB_SIZE as usize);
        assert_eq!(
            Keychain.write(&account, Some(&credential)),
            Err(ProviderError::CredentialTooLong)
        );
        assert_eq!(Keychain.read(&account).unwrap().unwrap().key, "replacement");
        Keychain.write(&account, None).unwrap();
        Keychain.write(&account, None).unwrap();
        assert!(Keychain.read(&account).unwrap().is_none());
    }
}
