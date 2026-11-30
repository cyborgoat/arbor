use reqwest::{Url, header::HeaderValue};
use serde::{Deserialize, Serialize};

#[cfg(test)]
use ts_rs::TS;

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[cfg_attr(test, derive(TS))]
#[serde(rename_all = "camelCase")]
pub struct ProviderConfig {
    pub base_url: String,
    pub model: String,
    pub context_tokens: Option<u32>,
    pub output_tokens: u32,
    pub timeout_seconds: u32,
    pub temperature: Option<f64>,
    pub streaming: bool,
    pub structured_output: bool,
    pub tool_calling: bool,
}

impl ProviderConfig {
    pub fn validate(mut self) -> Result<Self, ProviderError> {
        let input = self.base_url.trim();
        if input.len() > 2048 || input.chars().any(char::is_control) {
            return Err(ProviderError::InvalidUrl);
        }
        let url = Url::parse(input).map_err(|_| ProviderError::InvalidUrl)?;
        if !matches!(url.scheme(), "http" | "https")
            || url.host().is_none()
            || !url.username().is_empty()
            || url.password().is_some()
            || url.query().is_some()
            || url.fragment().is_some()
        {
            return Err(ProviderError::InvalidUrl);
        }
        self.base_url = url.as_str().trim_end_matches('/').to_owned();
        if url
            .path()
            .trim_end_matches('/')
            .ends_with("/chat/completions")
        {
            return Err(ProviderError::InvalidUrl);
        }

        self.model = self.model.trim().to_owned();
        if self.model.is_empty()
            || self.model.chars().count() > 256
            || self.model.chars().any(char::is_control)
        {
            return Err(ProviderError::InvalidModel);
        }
        if !(1..=131_072).contains(&self.output_tokens)
            || self
                .context_tokens
                .is_some_and(|limit| limit <= self.output_tokens || limit > 10_000_000)
            || !(1..=300).contains(&self.timeout_seconds)
            || self
                .temperature
                .is_some_and(|value| !(0.0..=2.0).contains(&value))
        {
            return Err(ProviderError::InvalidLimits);
        }
        Ok(self)
    }

    pub fn chat_url(&self) -> Result<Url, ProviderError> {
        Url::parse(&format!("{}/chat/completions", self.base_url))
            .map_err(|_| ProviderError::InvalidUrl)
    }
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[cfg_attr(test, derive(TS))]
#[serde(rename_all = "camelCase")]
pub struct ProviderSettings {
    pub config: ProviderConfig,
    pub has_api_key: bool,
}

#[derive(Deserialize)]
#[cfg_attr(test, derive(TS))]
#[serde(rename_all = "camelCase")]
pub struct SaveProviderInput {
    pub config: ProviderConfig,
    pub api_key: Option<String>,
    pub remove_api_key: bool,
}

pub fn bearer_header(key: &str) -> Result<HeaderValue, ProviderError> {
    if key.is_empty() || key.len() > 4096 || !key.bytes().all(|byte| byte.is_ascii_graphic()) {
        return Err(ProviderError::InvalidKey);
    }
    let mut value =
        HeaderValue::from_str(&format!("Bearer {key}")).map_err(|_| ProviderError::InvalidKey)?;
    value.set_sensitive(true);
    Ok(value)
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[cfg_attr(test, derive(TS))]
#[serde(rename_all = "camelCase")]
pub enum ProviderError {
    InvalidUrl,
    InvalidModel,
    InvalidLimits,
    InvalidKey,
    KeyEndpointChanged,
    CredentialStore,
    CredentialMissing,
    Storage,
    NotConfigured,
    TestInProgress,
    Cancelled,
    Timeout,
    Unreachable,
    Redirect,
    Authentication,
    RateLimited,
    RequestRejected,
    UnsupportedCapability,
    MalformedResponse,
    ResponseTooLarge,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[cfg_attr(test, derive(TS))]
#[serde(rename_all = "camelCase")]
pub enum ConnectionMode {
    Streaming,
    NonStreaming,
    Fallback,
}

#[derive(Clone, Copy, Serialize)]
#[cfg_attr(test, derive(TS))]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum ConnectionEvent {
    Receiving,
    CheckingStructuredOutput,
    CheckingToolCalling,
    Connected { mode: ConnectionMode },
    Failed { error: ProviderError },
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{env, fs, path::Path};

    #[test]
    fn ipc_contracts_match() {
        let config = ts_rs::Config::default();
        let declarations = [
            ProviderConfig::decl(&config),
            ProviderSettings::decl(&config),
            SaveProviderInput::decl(&config),
            ProviderError::decl(&config),
            ConnectionMode::decl(&config),
            ConnectionEvent::decl(&config),
        ];
        let mut generated = String::from("// Generated from Rust IPC types. See AGENTS.md.\n");
        for declaration in declarations {
            generated.push_str(&format!("\nexport {declaration}\n"));
        }

        let path = Path::new(env!("CARGO_MANIFEST_DIR")).join("../src/lib/provider.gen.ts");
        if env::var_os("ARBOR_UPDATE_CONTRACTS").is_some() {
            fs::write(path, generated).unwrap();
        } else {
            assert_eq!(
                fs::read_to_string(path).unwrap(),
                generated,
                "Run the contract generation command in AGENTS.md"
            );
        }
    }

    #[test]
    fn normalizes_http_endpoints_and_excludes_embedded_secrets() {
        let config = super::super::test_config(" http://[::1]:11434/v1/ ");
        let validated = config.validate().unwrap();
        assert_eq!(validated.base_url, "http://[::1]:11434/v1");
        assert_eq!(validated.chat_url().unwrap().path(), "/v1/chat/completions");

        for url in [
            "ftp://localhost",
            "https://user:secret@example.com/v1",
            "https://example.com/v1?token=secret",
            "https://example.com/v1#secret",
            "https://example.com/v1/chat/completions/",
        ] {
            assert_eq!(
                super::super::test_config(url).validate(),
                Err(ProviderError::InvalidUrl)
            );
        }
        assert!(bearer_header("test-key").unwrap().is_sensitive());
        assert_eq!(bearer_header("key\r\n"), Err(ProviderError::InvalidKey));
    }
}
