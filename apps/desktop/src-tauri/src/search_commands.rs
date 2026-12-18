use std::sync::{
    OnceLock,
    atomic::{AtomicBool, Ordering},
};

use tauri::{AppHandle, Manager, State, async_runtime};
use tokio_util::sync::CancellationToken;

use crate::{
    ai::Keychain,
    commands::AppState,
    search::{
        SaveSearchInput, SearchConfig, SearchError, SearchSettings, WebSearchClient, WebSource,
        build_search_query,
    },
};

#[derive(Default)]
pub(crate) struct SearchRuntime {
    test_in_progress: AtomicBool,
    client: OnceLock<WebSearchClient>,
}

impl SearchRuntime {
    pub(crate) fn client(&self) -> Result<&WebSearchClient, SearchError> {
        if self.client.get().is_none() {
            let _ = self.client.set(WebSearchClient::new()?);
        }
        self.client.get().ok_or(SearchError::Unreachable)
    }
}

/// Soft-fail helper for structured generation: returns sources when search is enabled, otherwise None.
pub(crate) async fn maybe_web_sources(
    app: &AppHandle,
    question: &str,
    goal: Option<&str>,
    cancel: &CancellationToken,
) -> Option<Vec<WebSource>> {
    let read_app = app.clone();
    let prepare = async_runtime::spawn_blocking(move || {
        let store = read_app.state::<AppState>();
        let settings = store.lock().ok()?.generation_search_settings()?;
        settings.connection(&Keychain).ok()
    });
    let connection = cancel.run_until_cancelled(prepare).await?.ok()??;
    web_sources(app, connection, question, goal, cancel).await
}

pub(crate) async fn web_sources(
    app: &AppHandle,
    (config, authorization): (SearchConfig, reqwest::header::HeaderValue),
    question: &str,
    goal: Option<&str>,
    cancel: &CancellationToken,
) -> Option<Vec<WebSource>> {
    let query = build_search_query(question, goal);
    let runtime = app.state::<SearchRuntime>();
    let client = runtime.client().ok()?;
    match client.search(&config, &authorization, &query, cancel).await {
        Ok(sources) if !sources.is_empty() => Some(sources),
        _ => None,
    }
}

#[tauri::command]
pub(crate) fn get_search_settings(
    state: State<'_, AppState>,
) -> Result<Option<SearchSettings>, SearchError> {
    state
        .lock()
        .map_err(|_| SearchError::Storage)?
        .search_settings()
}

#[tauri::command]
pub(crate) async fn save_search_settings(
    app: AppHandle,
    input: SaveSearchInput,
) -> Result<SearchSettings, SearchError> {
    async_runtime::spawn_blocking(move || {
        app.state::<AppState>()
            .lock()
            .map_err(|_| SearchError::Storage)?
            .save_search_settings(input, &Keychain)
    })
    .await
    .map_err(|_| SearchError::Storage)?
}

#[tauri::command]
pub(crate) async fn test_web_search(
    app: AppHandle,
    runtime: State<'_, SearchRuntime>,
    query: Option<String>,
) -> Result<Vec<WebSource>, SearchError> {
    if runtime
        .test_in_progress
        .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
        .is_err()
    {
        return Err(SearchError::TestInProgress);
    }

    let result = async {
        let read_app = app.clone();
        let prepare = async_runtime::spawn_blocking(move || {
            let store = read_app.state::<AppState>();
            let store = store.lock().map_err(|_| SearchError::Storage)?;
            store.search_connection(&Keychain)
        });
        let (config, authorization) = prepare.await.map_err(|_| SearchError::Storage)??;
        let query = query
            .map(|value| value.trim().to_owned())
            .filter(|value| !value.is_empty())
            .unwrap_or_else(|| "transformer attention mechanisms".to_owned());
        runtime
            .client()?
            .search(&config, &authorization, &query, &CancellationToken::new())
            .await
    }
    .await;

    runtime.test_in_progress.store(false, Ordering::SeqCst);
    result
}
