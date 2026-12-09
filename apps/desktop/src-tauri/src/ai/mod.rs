mod credentials;
mod gateway;
mod settings;

pub(crate) use credentials::{CredentialStore, Keychain, StoredCredential};
pub(crate) use gateway::ProviderGateway;
pub(crate) use settings::{
    ConnectionEvent, ConnectionMode, DEFAULT_TIMEOUT_SECONDS, ProviderConfig, ProviderError,
    ProviderSettings, SaveProviderInput, bearer_header, validate_profile_name,
};

#[cfg(test)]
pub(crate) fn test_config(base_url: &str) -> ProviderConfig {
    ProviderConfig {
        base_url: base_url.into(),
        model: "fixture-model".into(),
        context_tokens: None,
        output_tokens: 512,
        timeout_seconds: 3,
        temperature: None,
        streaming: true,
        structured_output: false,
        tool_calling: false,
    }
}
