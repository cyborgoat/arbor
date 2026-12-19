use reqwest::{Url, header::HeaderValue};
use serde::{Deserialize, Serialize};

#[cfg(test)]
use ts_rs::TS;

use crate::ai::bearer_header;

pub const DEFAULT_SEARCH_BASE_URL: &str = "https://api.tavily.com";
pub const DEFAULT_MAX_RESULTS: u8 = 5;
pub const MAX_MAX_RESULTS: u8 = 10;
pub const DEFAULT_SEARCH_TIMEOUT_SECONDS: u32 = 20;
pub const MAX_SEARCH_TIMEOUT_SECONDS: u32 = 60;

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq, Serialize)]
#[cfg_attr(test, derive(TS))]
#[serde(rename_all = "camelCase")]
pub enum SearchKind {
    Tavily,
    Brave,
    Exa,
}

impl SearchKind {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Tavily => "tavily",
            Self::Brave => "brave",
            Self::Exa => "exa",
        }
    }

    pub fn authorization(self, key: &str) -> Result<HeaderValue, SearchError> {
        match self {
            Self::Tavily => bearer_header(key).map_err(|_| SearchError::InvalidKey),
            Self::Brave | Self::Exa => {
                let mut header = HeaderValue::from_str(key).map_err(|_| SearchError::InvalidKey)?;
                header.set_sensitive(true);
                Ok(header)
            }
        }
    }
}

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[cfg_attr(test, derive(TS))]
#[serde(rename_all = "camelCase")]
pub struct SearchConfig {
    pub kind: SearchKind,
    pub base_url: String,
    pub enabled_for_generation: bool,
    pub max_results: u8,
    pub timeout_seconds: u32,
}

impl Default for SearchConfig {
    fn default() -> Self {
        Self {
            kind: SearchKind::Tavily,
            base_url: DEFAULT_SEARCH_BASE_URL.to_owned(),
            enabled_for_generation: false,
            max_results: DEFAULT_MAX_RESULTS,
            timeout_seconds: DEFAULT_SEARCH_TIMEOUT_SECONDS,
        }
    }
}

impl SearchConfig {
    pub fn validate(mut self) -> Result<Self, SearchError> {
        let input = self.base_url.trim();
        if input.len() > 2048 || input.chars().any(char::is_control) {
            return Err(SearchError::InvalidUrl);
        }
        let url = Url::parse(input).map_err(|_| SearchError::InvalidUrl)?;
        if !matches!(url.scheme(), "http" | "https")
            || url.host().is_none()
            || !url.username().is_empty()
            || url.password().is_some()
            || url.query().is_some()
            || url.fragment().is_some()
        {
            return Err(SearchError::InvalidUrl);
        }
        self.base_url = url.as_str().trim_end_matches('/').to_owned();
        if url.path().trim_end_matches('/').ends_with("/search") {
            return Err(SearchError::InvalidUrl);
        }
        if !(1..=MAX_MAX_RESULTS).contains(&self.max_results)
            || !(1..=MAX_SEARCH_TIMEOUT_SECONDS).contains(&self.timeout_seconds)
        {
            return Err(SearchError::InvalidLimits);
        }
        Ok(self)
    }

    pub fn search_url(&self) -> Result<Url, SearchError> {
        let path = match self.kind {
            SearchKind::Tavily | SearchKind::Exa => "/search",
            SearchKind::Brave => "/res/v1/web/search",
        };
        Url::parse(&format!("{}{path}", self.base_url)).map_err(|_| SearchError::InvalidUrl)
    }

    pub fn credential_scope(&self) -> String {
        // Keep the original Tavily binding readable across upgrades.
        match self.kind {
            SearchKind::Tavily => self.base_url.clone(),
            kind => format!("{}:{}", kind.as_str(), self.base_url),
        }
    }
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[cfg_attr(test, derive(TS))]
#[serde(rename_all = "camelCase")]
pub struct SearchSettings {
    pub id: String,
    pub config: SearchConfig,
    pub has_api_key: bool,
    pub updated_at: String,
}

#[derive(Deserialize)]
#[cfg_attr(test, derive(TS))]
#[serde(rename_all = "camelCase")]
pub struct SaveSearchInput {
    pub config: SearchConfig,
    pub api_key: Option<String>,
    pub remove_api_key: bool,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[cfg_attr(test, derive(TS))]
#[serde(rename_all = "camelCase")]
pub struct WebSource {
    pub title: String,
    pub url: String,
    pub snippet: String,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[cfg_attr(test, derive(TS))]
#[serde(rename_all = "camelCase")]
pub enum SearchError {
    InvalidUrl,
    InvalidLimits,
    InvalidKey,
    KeyEndpointChanged,
    CredentialStore,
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
    MalformedResponse,
    ResponseTooLarge,
}

pub fn validate_search_key(key: &str) -> Result<String, SearchError> {
    let key = key.trim().to_owned();
    bearer_header(&key).map_err(|_| SearchError::InvalidKey)?;
    Ok(key)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ipc_contracts_match() {
        let config = ts_rs::Config::default();
        crate::ipc_contracts::check(
            "search.gen.ts",
            &[],
            &[
                SearchKind::decl(&config),
                SearchConfig::decl(&config),
                SearchSettings::decl(&config),
                SaveSearchInput::decl(&config),
                WebSource::decl(&config),
                SearchError::decl(&config),
            ],
        );
    }

    #[test]
    fn normalizes_tavily_base_url() {
        let validated = SearchConfig {
            base_url: " https://api.tavily.com/ ".into(),
            ..SearchConfig::default()
        }
        .validate()
        .unwrap();
        assert_eq!(validated.base_url, "https://api.tavily.com");
        assert_eq!(
            validated.search_url().unwrap().as_str(),
            "https://api.tavily.com/search"
        );
        assert_eq!(
            SearchConfig {
                base_url: "https://api.tavily.com/search".into(),
                ..SearchConfig::default()
            }
            .validate(),
            Err(SearchError::InvalidUrl)
        );
    }
}
