use reqwest::{Url, header::HeaderValue};
use serde::{Deserialize, Serialize};

#[cfg(test)]
use ts_rs::TS;

/// Default completion budget for new provider profiles.
/// Aligns with Gemini’s common 65,536 output default and sits under OpenAI/Anthropic 128K ceilings.
pub const DEFAULT_OUTPUT_TOKENS: u32 = 65_536;
pub const MAX_OUTPUT_TOKENS: u32 = 131_072;
/// Default request deadline for new provider profiles (long enough for detailed study guides).
pub const DEFAULT_TIMEOUT_SECONDS: u32 = 300;
pub const MAX_TIMEOUT_SECONDS: u32 = 600;
const CHAT_PATH: &str = "/chat/completions";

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

impl Default for ProviderConfig {
    fn default() -> Self {
        Self {
            base_url: String::new(),
            model: String::new(),
            context_tokens: None,
            output_tokens: DEFAULT_OUTPUT_TOKENS,
            timeout_seconds: DEFAULT_TIMEOUT_SECONDS,
            temperature: None,
            streaming: true,
            structured_output: false,
            tool_calling: false,
        }
    }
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
        // Keep one canonical base URL for both credential binding and request construction.
        let path = url.path().trim_end_matches('/');
        let base = path
            .strip_suffix(CHAT_PATH)
            .unwrap_or(path)
            .trim_end_matches('/');
        if base.ends_with(CHAT_PATH) {
            return Err(ProviderError::InvalidUrl);
        }
        self.base_url = format!("{}{base}", url.origin().ascii_serialization());

        self.model = self.model.trim().to_owned();
        if self.model.is_empty()
            || self.model.chars().count() > 256
            || self.model.chars().any(char::is_control)
        {
            return Err(ProviderError::InvalidModel);
        }
        if !(1..=MAX_OUTPUT_TOKENS).contains(&self.output_tokens)
            || self
                .context_tokens
                .is_some_and(|limit| limit <= self.output_tokens || limit > 10_000_000)
            || !(1..=MAX_TIMEOUT_SECONDS).contains(&self.timeout_seconds)
            || self
                .temperature
                .is_some_and(|value| !(0.0..=2.0).contains(&value))
        {
            return Err(ProviderError::InvalidLimits);
        }
        Ok(self)
    }

    pub fn chat_url(&self) -> Result<Url, ProviderError> {
        Url::parse(&format!("{}{CHAT_PATH}", self.base_url)).map_err(|_| ProviderError::InvalidUrl)
    }
}

pub fn validate_profile_name(name: &str) -> Result<String, ProviderError> {
    let trimmed = name.trim();
    if trimmed.is_empty() || trimmed.chars().count() > 80 || trimmed.chars().any(char::is_control) {
        return Err(ProviderError::InvalidName);
    }
    Ok(trimmed.to_owned())
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[cfg_attr(test, derive(TS))]
#[serde(rename_all = "camelCase")]
pub struct ProviderSettings {
    pub id: String,
    pub name: String,
    pub is_active: bool,
    pub config: ProviderConfig,
    pub has_api_key: bool,
    pub updated_at: String,
}

#[derive(Deserialize)]
#[cfg_attr(test, derive(TS))]
#[serde(rename_all = "camelCase")]
pub struct SaveProviderInput {
    pub id: Option<String>,
    pub name: String,
    pub activate: bool,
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
    InvalidName,
    InvalidUrl,
    InvalidModel,
    InvalidLimits,
    InvalidKey,
    KeyEndpointChanged,
    NotFound,
    CredentialStore,
    #[cfg_attr(not(windows), allow(dead_code))]
    CredentialTooLong,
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

    #[test]
    fn ipc_contracts_match() {
        let config = ts_rs::Config::default();
        crate::ipc_contracts::check(
            "provider.gen.ts",
            &[],
            &[
                ProviderConfig::decl(&config),
                ProviderSettings::decl(&config),
                SaveProviderInput::decl(&config),
                ProviderError::decl(&config),
                ConnectionMode::decl(&config),
                ConnectionEvent::decl(&config),
            ],
        );
    }

    #[test]
    fn default_output_tokens_match_current_provider_ceilings() {
        const {
            assert!(DEFAULT_OUTPUT_TOKENS <= MAX_OUTPUT_TOKENS);
        }
        assert_eq!(
            ProviderConfig::default().output_tokens,
            DEFAULT_OUTPUT_TOKENS
        );
        assert_eq!(MAX_OUTPUT_TOKENS, 131_072);
    }

    #[test]
    fn normalizes_http_endpoints_and_excludes_embedded_secrets() {
        let config = super::super::test_config(" http://[::1]:11434/v1/ ");
        let validated = config.validate().unwrap();
        assert_eq!(validated.base_url, "http://[::1]:11434/v1");
        assert_eq!(validated.chat_url().unwrap().path(), "/v1/chat/completions");

        for base in [
            "http://192.168.1.10:8000/v1",
            "http://inference",
            "https://example.com/api/v1",
        ] {
            let full = format!("{base}/chat/completions");
            let config = super::super::test_config(&format!("{full}/"))
                .validate()
                .unwrap();
            assert_eq!(config.base_url, base);
            assert_eq!(config.chat_url().unwrap().as_str(), full);
            assert_eq!(config.clone().validate().unwrap(), config);
        }

        for url in [
            "ftp://localhost",
            "https://user:secret@example.com/v1",
            "https://example.com/v1?token=secret",
            "https://example.com/v1#secret",
            "https://example.com/v1/chat/completions/chat/completions",
        ] {
            assert_eq!(
                super::super::test_config(url).validate(),
                Err(ProviderError::InvalidUrl)
            );
        }
        assert!(bearer_header("test-key").unwrap().is_sensitive());
        assert_eq!(bearer_header("key\r\n"), Err(ProviderError::InvalidKey));
        assert_eq!(validate_profile_name("  "), Err(ProviderError::InvalidName));
        assert_eq!(
            validate_profile_name("OpenAI GPT-4o").unwrap(),
            "OpenAI GPT-4o"
        );
    }
}
