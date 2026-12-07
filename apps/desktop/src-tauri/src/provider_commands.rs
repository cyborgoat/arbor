use std::sync::{Mutex, OnceLock};

use tauri::{AppHandle, Manager, State, async_runtime, ipc::Channel};
use tokio_util::sync::CancellationToken;
use uuid::Uuid;

use crate::{
    ai::{
        ConnectionEvent, Keychain, ProviderError, ProviderGateway, ProviderSettings,
        SaveProviderInput,
    },
    commands::AppState,
};

#[derive(Default)]
pub(crate) struct ProviderRuntime {
    active: Mutex<Option<(Uuid, CancellationToken)>>,
    gateway: OnceLock<ProviderGateway>,
}

impl ProviderRuntime {
    pub(crate) fn gateway(&self) -> Result<&ProviderGateway, ProviderError> {
        if self.gateway.get().is_none() {
            let _ = self.gateway.set(ProviderGateway::new()?);
        }
        self.gateway.get().ok_or(ProviderError::Unreachable)
    }
}

#[tauri::command]
pub(crate) fn get_provider_settings(
    state: State<'_, AppState>,
) -> Result<Option<ProviderSettings>, ProviderError> {
    state
        .lock()
        .map_err(|_| ProviderError::Storage)?
        .provider_settings()
}

#[tauri::command]
pub(crate) fn list_provider_profiles(
    state: State<'_, AppState>,
) -> Result<Vec<ProviderSettings>, ProviderError> {
    state
        .lock()
        .map_err(|_| ProviderError::Storage)?
        .list_provider_profiles()
}

#[tauri::command]
pub(crate) async fn save_provider_settings(
    app: AppHandle,
    input: SaveProviderInput,
) -> Result<ProviderSettings, ProviderError> {
    async_runtime::spawn_blocking(move || {
        app.state::<AppState>()
            .lock()
            .map_err(|_| ProviderError::Storage)?
            .save_provider_settings(input, &Keychain)
    })
    .await
    .map_err(|_| ProviderError::Storage)?
}

#[tauri::command]
pub(crate) fn activate_provider_profile(
    state: State<'_, AppState>,
    profile_id: String,
) -> Result<ProviderSettings, ProviderError> {
    state
        .lock()
        .map_err(|_| ProviderError::Storage)?
        .activate_provider_profile(&profile_id)
}

#[tauri::command]
pub(crate) async fn delete_provider_profile(
    app: AppHandle,
    profile_id: String,
) -> Result<(), ProviderError> {
    async_runtime::spawn_blocking(move || {
        app.state::<AppState>()
            .lock()
            .map_err(|_| ProviderError::Storage)?
            .delete_provider_profile(&profile_id, &Keychain)
    })
    .await
    .map_err(|_| ProviderError::Storage)?
}

#[tauri::command]
pub(crate) fn start_provider_test(
    app: AppHandle,
    tests: State<'_, ProviderRuntime>,
    profile_id: Option<String>,
    on_event: Channel<ConnectionEvent>,
) -> Result<String, ProviderError> {
    let mut active = tests.active.lock().map_err(|_| ProviderError::Storage)?;
    if active.is_some() {
        return Err(ProviderError::TestInProgress);
    }
    let id = Uuid::new_v4();
    let cancel = CancellationToken::new();
    *active = Some((id, cancel.clone()));

    async_runtime::spawn(async move {
        let tests = app.state::<ProviderRuntime>();
        let result = async {
            let gateway = tests.gateway()?;

            let app = app.clone();
            let configuration = async_runtime::spawn_blocking(move || {
                let store = app.state::<AppState>();
                let store = store.lock().map_err(|_| ProviderError::Storage)?;
                match profile_id.as_deref() {
                    Some(target_id) => store.provider_connection_for_id(target_id, &Keychain),
                    None => store.provider_connection(&Keychain),
                }
            });
            let (config, authorization) = cancel
                .run_until_cancelled(configuration)
                .await
                .ok_or(ProviderError::Cancelled)?
                .map_err(|_| ProviderError::Storage)??;
            gateway
                .test_connection(&config, authorization.as_ref(), &cancel, |event| {
                    on_event.send(event).map_err(|_| ProviderError::Cancelled)
                })
                .await
        }
        .await;
        if let Ok(mut active) = tests.active.lock() {
            *active = None;
        }
        let event = match result {
            Ok(mode) => ConnectionEvent::Connected { mode },
            Err(error) => ConnectionEvent::Failed { error },
        };
        let _ = on_event.send(event);
    });

    Ok(id.to_string())
}

#[tauri::command]
pub(crate) fn cancel_provider_test(
    tests: State<'_, ProviderRuntime>,
    run_id: String,
) -> Result<(), ProviderError> {
    if let Some((id, token)) = tests
        .active
        .lock()
        .map_err(|_| ProviderError::Storage)?
        .as_ref()
        && Uuid::parse_str(&run_id).is_ok_and(|run_id| run_id == *id)
    {
        token.cancel();
    }
    Ok(())
}
