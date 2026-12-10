use std::time::Duration;

use reqwest::{
    Client, StatusCode,
    header::{AUTHORIZATION, CONTENT_TYPE, HeaderValue},
};
use serde::Deserialize;
use serde_json::{Value, json};
use tokio_util::sync::CancellationToken;

use super::{SearchConfig, SearchError, SearchKind, WebSource};

const MAX_BODY_BYTES: usize = 512 * 1024;
const MAX_SNIPPET_CHARS: usize = 1_200;
const MAX_TITLE_CHARS: usize = 200;

pub(crate) struct WebSearchClient(Client);

impl WebSearchClient {
    pub fn new() -> Result<Self, SearchError> {
        let _ = rustls::crypto::ring::default_provider().install_default();
        Client::builder()
            .redirect(reqwest::redirect::Policy::none())
            .retry(reqwest::retry::never())
            .no_proxy()
            .build()
            .map(Self)
            .map_err(|_| SearchError::Unreachable)
    }

    pub async fn search(
        &self,
        config: &SearchConfig,
        authorization: &HeaderValue,
        query: &str,
        cancel: &CancellationToken,
    ) -> Result<Vec<WebSource>, SearchError> {
        let query = normalize_query(query)?;
        let operation = async {
            match config.kind {
                SearchKind::Tavily => self.tavily_search(config, authorization, &query).await,
            }
        };
        with_deadline(config, cancel, operation).await
    }

    async fn tavily_search(
        &self,
        config: &SearchConfig,
        authorization: &HeaderValue,
        query: &str,
    ) -> Result<Vec<WebSource>, SearchError> {
        let url = config.search_url()?;
        let body = json!({
            "query": query,
            "max_results": config.max_results,
            "search_depth": "basic",
            "include_answer": false,
            "include_raw_content": false,
            "include_images": false,
        });
        let response = self
            .0
            .post(url)
            .header(AUTHORIZATION, authorization.clone())
            .header(CONTENT_TYPE, "application/json")
            .json(&body)
            .send()
            .await
            .map_err(transport_error)?;
        let status = response.status();
        let bytes = response
            .bytes()
            .await
            .map_err(|_| SearchError::Unreachable)?;
        if bytes.len() > MAX_BODY_BYTES {
            return Err(SearchError::ResponseTooLarge);
        }
        match status {
            StatusCode::OK => parse_tavily_results(&bytes),
            StatusCode::UNAUTHORIZED | StatusCode::FORBIDDEN => Err(SearchError::Authentication),
            StatusCode::TOO_MANY_REQUESTS => Err(SearchError::RateLimited),
            StatusCode::TEMPORARY_REDIRECT
            | StatusCode::PERMANENT_REDIRECT
            | StatusCode::MOVED_PERMANENTLY
            | StatusCode::FOUND
            | StatusCode::SEE_OTHER => Err(SearchError::Redirect),
            _ => Err(SearchError::RequestRejected),
        }
    }
}

fn normalize_query(query: &str) -> Result<String, SearchError> {
    let trimmed = query.split_whitespace().collect::<Vec<_>>().join(" ");
    if trimmed.is_empty() || trimmed.chars().count() > 500 {
        return Err(SearchError::MalformedResponse);
    }
    Ok(trimmed)
}

pub(crate) fn build_search_query(question: &str, goal: Option<&str>) -> String {
    let question = question.trim();
    match goal.map(str::trim).filter(|goal| !goal.is_empty()) {
        Some(goal) => format!("{question} {goal}"),
        None => question.to_owned(),
    }
}

fn parse_tavily_results(bytes: &[u8]) -> Result<Vec<WebSource>, SearchError> {
    #[derive(Deserialize)]
    struct TavilyResponse {
        results: Option<Vec<TavilyResult>>,
    }
    #[derive(Deserialize)]
    struct TavilyResult {
        title: Option<String>,
        url: Option<String>,
        content: Option<String>,
    }

    let parsed: TavilyResponse =
        serde_json::from_slice(bytes).map_err(|_| SearchError::MalformedResponse)?;
    let mut sources = Vec::new();
    for entry in parsed.results.unwrap_or_default() {
        let title = truncate(entry.title.unwrap_or_default().trim(), MAX_TITLE_CHARS);
        let url = entry.url.unwrap_or_default().trim().to_owned();
        let snippet = truncate(entry.content.unwrap_or_default().trim(), MAX_SNIPPET_CHARS);
        if title.is_empty() || url.is_empty() || snippet.is_empty() {
            continue;
        }
        if !(url.starts_with("https://") || url.starts_with("http://")) {
            continue;
        }
        sources.push(WebSource {
            title,
            url,
            snippet,
        });
    }
    Ok(sources)
}

fn truncate(value: &str, max_chars: usize) -> String {
    let count = value.chars().count();
    if count <= max_chars {
        return value.to_owned();
    }
    value.chars().take(max_chars).collect()
}

async fn with_deadline<T>(
    config: &SearchConfig,
    cancel: &CancellationToken,
    operation: impl std::future::Future<Output = Result<T, SearchError>>,
) -> Result<T, SearchError> {
    let timeout = Duration::from_secs(u64::from(config.timeout_seconds));
    tokio::select! {
        _ = cancel.cancelled() => Err(SearchError::Cancelled),
        result = tokio::time::timeout(timeout, operation) => match result {
            Ok(inner) => inner,
            Err(_) => Err(SearchError::Timeout),
        }
    }
}

fn transport_error(error: reqwest::Error) -> SearchError {
    if error.is_timeout() {
        SearchError::Timeout
    } else if error.is_redirect() {
        SearchError::Redirect
    } else {
        SearchError::Unreachable
    }
}

pub(crate) fn sources_json(sources: &[WebSource]) -> Value {
    json!(
        sources
            .iter()
            .map(|source| json!({
                "title": source.title,
                "url": source.url,
                "snippet": source.snippet,
            }))
            .collect::<Vec<_>>()
    )
}

#[cfg(test)]
mod tests {
    use std::{
        io::{BufRead, BufReader, Read, Write},
        net::TcpListener,
        thread,
    };

    use super::*;
    use crate::ai::bearer_header;

    enum Reply {
        Json(u16, &'static str),
        Redirect,
        Stall,
    }

    fn mock_search(replies: Vec<Reply>) -> (SearchConfig, thread::JoinHandle<()>) {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        let task = thread::spawn(move || {
            for reply in replies {
                let (stream, _) = listener.accept().unwrap();
                stream
                    .set_read_timeout(Some(Duration::from_secs(4)))
                    .unwrap();
                let mut reader = BufReader::new(stream);
                let mut request_line = String::new();
                reader.read_line(&mut request_line).unwrap();
                let mut length = 0;
                loop {
                    let mut line = String::new();
                    if reader.read_line(&mut line).unwrap() == 0 || line == "\r\n" {
                        break;
                    }
                    if let Some((name, value)) = line.split_once(':')
                        && name.eq_ignore_ascii_case("content-length")
                    {
                        length = value.trim().parse().unwrap();
                    }
                }
                let mut body = vec![0; length];
                reader.read_exact(&mut body).unwrap();
                let stream = reader.get_mut();
                match reply {
                    Reply::Json(status, payload) => write!(
                        stream,
                        "HTTP/1.1 {status} Fixture\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{payload}",
                        payload.len()
                    )
                    .unwrap(),
                    Reply::Redirect => write!(
                        stream,
                        "HTTP/1.1 307 Temporary Redirect\r\nLocation: https://example.com\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"
                    )
                    .unwrap(),
                    Reply::Stall => {
                        // Leave the response unfinished until the client times out or cancels.
                        let _ = reader.read(&mut [0]);
                    }
                }
                assert!(request_line.contains("POST /search"));
                let parsed: Value = serde_json::from_slice(&body).unwrap();
                assert_eq!(parsed["query"], "attention mechanisms");
            }
        });
        (
            SearchConfig {
                kind: SearchKind::Tavily,
                base_url: format!("http://127.0.0.1:{port}"),
                enabled_for_generation: true,
                max_results: 3,
                timeout_seconds: 2,
            },
            task,
        )
    }

    #[tokio::test]
    async fn parses_tavily_results() {
        let (config, mock) = mock_search(vec![Reply::Json(
            200,
            r#"{"results":[{"title":"Attention","url":"https://example.com/a","content":"Softmax over keys."},{"title":"","url":"https://example.com/b","content":"skip"},{"title":"Bad","url":"ftp://example.com","content":"skip"}]}"#,
        )]);
        let client = WebSearchClient::new().unwrap();
        let auth = bearer_header("tvly-test").unwrap();
        let sources = client
            .search(
                &config,
                &auth,
                "attention mechanisms",
                &CancellationToken::new(),
            )
            .await
            .unwrap();
        assert_eq!(sources.len(), 1);
        assert_eq!(sources[0].title, "Attention");
        assert_eq!(sources[0].url, "https://example.com/a");
        mock.join().unwrap();
    }

    #[tokio::test]
    async fn maps_auth_and_redirect_failures() {
        let (config, mock) = mock_search(vec![Reply::Json(401, r#"{"error":"nope"}"#)]);
        let client = WebSearchClient::new().unwrap();
        let auth = bearer_header("tvly-test").unwrap();
        assert_eq!(
            client
                .search(
                    &config,
                    &auth,
                    "attention mechanisms",
                    &CancellationToken::new()
                )
                .await,
            Err(SearchError::Authentication)
        );
        mock.join().unwrap();

        let (config, mock) = mock_search(vec![Reply::Redirect]);
        assert_eq!(
            client
                .search(
                    &config,
                    &auth,
                    "attention mechanisms",
                    &CancellationToken::new()
                )
                .await,
            Err(SearchError::Redirect)
        );
        mock.join().unwrap();
    }

    #[tokio::test]
    async fn times_out_stalled_search() {
        let (config, mock) = mock_search(vec![Reply::Stall]);
        let client = WebSearchClient::new().unwrap();
        let auth = bearer_header("tvly-test").unwrap();
        assert_eq!(
            client
                .search(
                    &config,
                    &auth,
                    "attention mechanisms",
                    &CancellationToken::new()
                )
                .await,
            Err(SearchError::Timeout)
        );
        mock.join().unwrap();
    }

    #[test]
    fn builds_query_from_question_and_goal() {
        assert_eq!(
            build_search_query("What is attention?", Some("Transformers")),
            "What is attention? Transformers"
        );
        assert_eq!(
            build_search_query("  What is attention?  ", Some("  ")),
            "What is attention?"
        );
    }
}
