use std::time::Duration;

use reqwest::{
    Client, StatusCode,
    header::{AUTHORIZATION, HeaderValue},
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
        let mut url = config.search_url()?;
        let request = match config.kind {
            SearchKind::Tavily => self
                .0
                .post(url)
                .header(AUTHORIZATION, authorization.clone())
                .json(&json!({
                    "query": query, "max_results": config.max_results,
                    "search_depth": "basic", "include_answer": false,
                    "include_raw_content": false, "include_images": false,
                })),
            SearchKind::Brave => {
                url.query_pairs_mut()
                    .append_pair("q", &query)
                    .append_pair("count", &config.max_results.to_string())
                    .append_pair("result_filter", "web")
                    .append_pair("text_decorations", "false");
                self.0
                    .get(url)
                    .header("X-Subscription-Token", authorization.clone())
            }
            SearchKind::Exa => self
                .0
                .post(url)
                .header("x-api-key", authorization.clone())
                .json(&json!({
                    "query": query, "numResults": config.max_results,
                    "contents": { "highlights": true },
                })),
        };
        with_deadline(config, cancel, async {
            let mut response = request.send().await.map_err(transport_error)?;
            match response.status() {
                StatusCode::OK => {
                    let mut bytes = Vec::new();
                    while let Some(chunk) = response.chunk().await.map_err(transport_error)? {
                        if bytes.len() + chunk.len() > MAX_BODY_BYTES {
                            return Err(SearchError::ResponseTooLarge);
                        }
                        bytes.extend_from_slice(&chunk);
                    }
                    parse_results(config, &bytes)
                }
                StatusCode::UNAUTHORIZED | StatusCode::FORBIDDEN => {
                    Err(SearchError::Authentication)
                }
                StatusCode::TOO_MANY_REQUESTS => Err(SearchError::RateLimited),
                StatusCode::TEMPORARY_REDIRECT
                | StatusCode::PERMANENT_REDIRECT
                | StatusCode::MOVED_PERMANENTLY
                | StatusCode::FOUND
                | StatusCode::SEE_OTHER => Err(SearchError::Redirect),
                _ => Err(SearchError::RequestRejected),
            }
        })
        .await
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

fn parse_results(config: &SearchConfig, bytes: &[u8]) -> Result<Vec<WebSource>, SearchError> {
    #[derive(Deserialize)]
    struct BraveResponse {
        web: Results,
    }
    #[derive(Deserialize)]
    struct Results {
        results: Vec<Entry>,
    }
    #[derive(Deserialize)]
    struct Entry {
        title: Option<String>,
        url: Option<String>,
        content: Option<String>,
        description: Option<String>,
        highlights: Option<Vec<String>>,
    }

    let parsed = match config.kind {
        SearchKind::Brave => serde_json::from_slice::<BraveResponse>(bytes).map(|r| r.web),
        SearchKind::Tavily | SearchKind::Exa => serde_json::from_slice::<Results>(bytes),
    }
    .map_err(|_| SearchError::MalformedResponse)?;
    let mut sources = Vec::new();
    for entry in parsed.results {
        let title = truncate(entry.title.unwrap_or_default().trim(), MAX_TITLE_CHARS);
        let url = entry.url.unwrap_or_default().trim().to_owned();
        let text = match config.kind {
            SearchKind::Tavily => entry.content.unwrap_or_default(),
            SearchKind::Brave => entry.description.unwrap_or_default(),
            SearchKind::Exa => entry.highlights.unwrap_or_default().join(" "),
        };
        let snippet = truncate(text.trim(), MAX_SNIPPET_CHARS);
        if title.is_empty() || url.is_empty() || snippet.is_empty() {
            continue;
        }
        if !reqwest::Url::parse(&url)
            .is_ok_and(|url| matches!(url.scheme(), "https" | "http") && url.has_host())
        {
            continue;
        }
        sources.push(WebSource {
            title,
            url,
            snippet,
        });
        if sources.len() == usize::from(config.max_results) {
            break;
        }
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

    fn mock_search(
        kind: SearchKind,
        replies: Vec<Reply>,
    ) -> (SearchConfig, thread::JoinHandle<()>) {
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
                let mut auth = Vec::new();
                loop {
                    let mut line = String::new();
                    if reader.read_line(&mut line).unwrap() == 0 || line == "\r\n" {
                        break;
                    }
                    let name = line.split(':').next().unwrap().to_ascii_lowercase();
                    if matches!(
                        name.as_str(),
                        "authorization" | "x-api-key" | "x-subscription-token"
                    ) {
                        auth.push(line.trim().to_ascii_lowercase());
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
                match kind {
                    SearchKind::Brave => {
                        assert_eq!(auth, ["x-subscription-token: fixture-key"]);
                        assert!(
                            request_line.starts_with(
                                "GET /res/v1/web/search?q=attention+mechanisms&count=3&"
                            )
                        );
                        assert!(request_line.contains("text_decorations=false"));
                        assert!(body.is_empty());
                    }
                    SearchKind::Tavily | SearchKind::Exa => {
                        assert!(request_line.contains("POST /search"));
                        let parsed: Value = serde_json::from_slice(&body).unwrap();
                        assert_eq!(parsed["query"], "attention mechanisms");
                        if kind == SearchKind::Exa {
                            assert_eq!(auth, ["x-api-key: fixture-key"]);
                            assert_eq!(parsed["numResults"], 3);
                            assert_eq!(parsed["contents"]["highlights"], true);
                        } else {
                            assert_eq!(auth, ["authorization: bearer tvly-test"]);
                            assert_eq!(parsed["max_results"], 3);
                        }
                    }
                }
            }
        });
        (
            SearchConfig {
                kind,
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
        let (config, mock) = mock_search(
            SearchKind::Tavily,
            vec![Reply::Json(
                200,
                r#"{"results":[{"title":"Attention","url":"https://example.com/a","content":"Softmax over keys."},{"title":"","url":"https://example.com/b","content":"skip"},{"title":"Bad","url":"ftp://example.com","content":"skip"}]}"#,
            )],
        );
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
    async fn brave_and_exa_send_provider_specific_requests_and_return_sources() {
        for (kind, body) in [
            (
                SearchKind::Brave,
                r#"{"web":{"results":[{"title":"Attention","url":"https://example.com","description":"One two"}]}}"#,
            ),
            (
                SearchKind::Exa,
                r#"{"results":[{"title":"Attention","url":"https://example.com","highlights":["One","two"]}]}"#,
            ),
        ] {
            let (config, mock) = mock_search(kind, vec![Reply::Json(200, body)]);
            let auth = kind.authorization("fixture-key").unwrap();
            assert!(auth.is_sensitive());
            let sources = WebSearchClient::new()
                .unwrap()
                .search(
                    &config,
                    &auth,
                    "attention mechanisms",
                    &CancellationToken::new(),
                )
                .await
                .unwrap();
            mock.join().unwrap();
            assert_eq!(
                sources,
                [WebSource {
                    title: "Attention".into(),
                    url: "https://example.com".into(),
                    snippet: "One two".into()
                }]
            );
        }
    }

    #[test]
    fn limits_valid_sources_and_rejects_unrecognized_responses() {
        let config = SearchConfig {
            max_results: 1,
            ..Default::default()
        };
        let body = br#"{"results":[{"title":"A","url":"https://a.test","content":"one"},{"title":"B","url":"https://b.test","content":"two"}]}"#;
        assert_eq!(parse_results(&config, body).unwrap().len(), 1);
        assert_eq!(
            parse_results(&config, b"{}"),
            Err(SearchError::MalformedResponse)
        );
    }

    #[tokio::test]
    async fn maps_auth_and_redirect_failures() {
        let (config, mock) = mock_search(
            SearchKind::Tavily,
            vec![Reply::Json(401, r#"{"error":"nope"}"#)],
        );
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

        let (config, mock) = mock_search(SearchKind::Tavily, vec![Reply::Redirect]);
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
        let (config, mock) = mock_search(SearchKind::Tavily, vec![Reply::Stall]);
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
