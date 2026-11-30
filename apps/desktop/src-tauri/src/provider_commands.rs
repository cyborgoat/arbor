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
pub(crate) struct ProviderTests {
    active: Mutex<Option<(Uuid, CancellationToken)>>,
    gateway: OnceLock<ProviderGateway>,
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
pub(crate) fn start_provider_test(
    app: AppHandle,
    tests: State<'_, ProviderTests>,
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
        let tests = app.state::<ProviderTests>();
        let result = async {
            if tests.gateway.get().is_none() {
                let _ = tests.gateway.set(ProviderGateway::new()?);
            }
            let gateway = tests.gateway.get().ok_or(ProviderError::Unreachable)?;

            let app = app.clone();
            let configuration = async_runtime::spawn_blocking(move || {
                app.state::<AppState>()
                    .lock()
                    .map_err(|_| ProviderError::Storage)?
                    .provider_connection(&Keychain)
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
    tests: State<'_, ProviderTests>,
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
