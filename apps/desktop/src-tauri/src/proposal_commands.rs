use std::sync::Mutex;

use tauri::{AppHandle, Manager, State, async_runtime, ipc::Channel};
use tokio_util::sync::CancellationToken;
use uuid::Uuid;

use crate::{
    ai::{Keychain, ProviderError},
    commands::AppState,
    proposals::{
        AcceptProposalInput, GraphProposal, ModelProposal, ProposalError, ProposalEvent,
        StartProposalInput, model_schema,
    },
    provider_commands::ProviderRuntime,
};

#[derive(Default)]
pub(crate) struct ProposalRuns(Mutex<Option<(Uuid, CancellationToken)>>);

#[tauri::command]
pub(crate) fn start_graph_proposal(
    app: AppHandle,
    runs: State<'_, ProposalRuns>,
    input: StartProposalInput,
    on_event: Channel<ProposalEvent>,
) -> Result<String, ProposalError> {
    let mut active = runs.0.lock().map_err(|_| ProposalError::Storage)?;
    if active.is_some() {
        return Err(ProposalError::InProgress);
    }
    let id = Uuid::new_v4();
    let cancel = CancellationToken::new();
    *active = Some((id, cancel.clone()));

    async_runtime::spawn(async move {
        let result = generate(&app, id, input, &cancel).await;
        let runs = app.state::<ProposalRuns>();
        let event = match result {
            Ok(proposal) => ProposalEvent::Ready { proposal },
            Err(error) => ProposalEvent::Failed { error },
        };
        if let Ok(mut active) = runs.0.lock() {
            *active = None;
        }
        if on_event.send(event).is_err() {
            let _ = discard_graph_proposal(app, id.to_string()).await;
        }
    });

    Ok(id.to_string())
}

async fn generate(
    app: &AppHandle,
    id: Uuid,
    input: StartProposalInput,
    cancel: &CancellationToken,
) -> Result<GraphProposal, ProposalError> {
    let read_app = app.clone();
    let prepare = async_runtime::spawn_blocking(move || {
        let store = read_app.state::<AppState>();
        let store = store.lock().map_err(|_| ProposalError::Storage)?;
        let context = store.proposal_context(input)?;
        let (config, authorization) = store.provider_connection(&Keychain)?;
        Ok::<_, ProposalError>((context, config, authorization))
    });
    let (context, config, authorization) = cancel
        .run_until_cancelled(prepare)
        .await
        .ok_or(ProviderError::Cancelled)?
        .map_err(|_| ProposalError::Storage)??;
    let (instructions, data) = context.prompts();
    let provider = app.state::<ProviderRuntime>();
    let output: ModelProposal = provider
        .gateway()?
        .generate_json(
            &config,
            authorization.as_ref(),
            (&instructions, &data),
            model_schema(),
            cancel,
            |output| context.validate(output),
        )
        .await?;

    let stage_app = app.clone();
    let cancel = cancel.clone();
    async_runtime::spawn_blocking(move || {
        let store = stage_app.state::<AppState>();
        let mut store = store.lock().map_err(|_| ProposalError::Storage)?;
        if cancel.is_cancelled() {
            return Err(ProviderError::Cancelled.into());
        }
        let proposal = store.stage_graph_proposal(id, &context, &config.model, output)?;
        if cancel.is_cancelled() {
            store.discard_graph_proposal(id)?;
            return Err(ProviderError::Cancelled.into());
        }
        Ok(proposal)
    })
    .await
    .map_err(|_| ProposalError::Storage)?
}

#[tauri::command]
pub(crate) fn cancel_graph_proposal(
    runs: State<'_, ProposalRuns>,
    run_id: String,
) -> Result<(), ProposalError> {
    let active = runs.0.lock().map_err(|_| ProposalError::Storage)?;
    if let Some((id, token)) = active.as_ref()
        && Uuid::parse_str(&run_id).is_ok_and(|run_id| run_id == *id)
    {
        token.cancel();
    }
    Ok(())
}

#[tauri::command]
pub(crate) async fn accept_graph_proposal(
    app: AppHandle,
    input: AcceptProposalInput,
) -> Result<u32, ProposalError> {
    async_runtime::spawn_blocking(move || {
        app.state::<AppState>()
            .lock()
            .map_err(|_| ProposalError::Storage)?
            .accept_graph_proposal(input)
    })
    .await
    .map_err(|_| ProposalError::Storage)?
}

#[tauri::command]
pub(crate) async fn discard_graph_proposal(
    app: AppHandle,
    proposal_id: String,
) -> Result<(), ProposalError> {
    let id = Uuid::parse_str(&proposal_id).map_err(|_| ProposalError::ProposalNotFound)?;
    async_runtime::spawn_blocking(move || {
        app.state::<AppState>()
            .lock()
            .map_err(|_| ProposalError::Storage)?
            .discard_graph_proposal(id)
    })
    .await
    .map_err(|_| ProposalError::Storage)?
}
