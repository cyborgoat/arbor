use std::{collections::HashMap, sync::Mutex};

use tauri::{AppHandle, Manager, State, async_runtime, ipc::Channel};
use tokio_util::sync::CancellationToken;
use uuid::Uuid;

use crate::{
    ai::{Keychain, ProviderError},
    commands::AppState,
    proposals::{
        AcceptProposalInput, AcceptProposalResult, GraphProposal, ModelProposal, ProposalError,
        ProposalEvent, StartProposalInput, model_schema,
    },
    provider_commands::ProviderRuntime,
    search_commands,
};

struct ActiveProposal {
    project: Uuid,
    node: Option<Uuid>,
    cancel: CancellationToken,
}

#[derive(Default)]
pub(crate) struct ProposalRuns(Mutex<HashMap<Uuid, ActiveProposal>>);

impl ProposalRuns {
    fn begin(
        &self,
        id: Uuid,
        project: &str,
        node: Option<&str>,
    ) -> Result<CancellationToken, ProposalError> {
        let project = Uuid::parse_str(project).map_err(|_| ProposalError::ProjectNotFound)?;
        let node = node
            .map(Uuid::parse_str)
            .transpose()
            .map_err(|_| ProposalError::TargetNotFound)?;
        let mut active = self.0.lock().map_err(|_| ProposalError::Storage)?;
        // Setup owns the project while it generates its initial set of questions.
        if active.contains_key(&id)
            || active.values().any(|run| {
                run.project == project && (run.node.is_none() || node.is_none() || run.node == node)
            })
        {
            return Err(ProposalError::InProgress);
        }
        let cancel = CancellationToken::new();
        active.insert(
            id,
            ActiveProposal {
                project,
                node,
                cancel: cancel.clone(),
            },
        );
        Ok(cancel)
    }

    fn cancel(&self, id: Uuid) -> Result<(), ProposalError> {
        let active = self.0.lock().map_err(|_| ProposalError::Storage)?;
        if let Some(run) = active.get(&id) {
            run.cancel.cancel();
        }
        Ok(())
    }

    fn finish(&self, id: Uuid) {
        if let Ok(mut active) = self.0.lock() {
            active.remove(&id);
        }
    }
}

enum GenerationTarget {
    Graph(StartProposalInput),
    Setup(String),
}

#[tauri::command]
pub(crate) fn start_graph_proposal(
    app: AppHandle,
    runs: State<'_, ProposalRuns>,
    input: StartProposalInput,
    on_event: Channel<ProposalEvent>,
) -> Result<String, ProposalError> {
    let id = Uuid::new_v4();
    let cancel = runs.begin(id, &input.project_id, Some(&input.target_node_id))?;

    async_runtime::spawn(async move {
        let result = generate(&app, id, GenerationTarget::Graph(input), &cancel).await;
        let runs = app.state::<ProposalRuns>();
        let event = match result {
            Ok(proposal) => ProposalEvent::Ready { proposal },
            Err(error) => ProposalEvent::Failed { error },
        };
        runs.finish(id);
        if on_event.send(event).is_err() {
            let _ = discard_graph_proposal(app, id.to_string()).await;
        }
    });

    Ok(id.to_string())
}

#[tauri::command]
pub(crate) async fn start_setup_questions(
    app: AppHandle,
    project_id: String,
    run_id: String,
) -> Result<(), ProposalError> {
    let id = Uuid::parse_str(&run_id).map_err(|_| ProposalError::InvalidDecision)?;
    let runs = app.state::<ProposalRuns>();
    let cancel = runs.begin(id, &project_id, None)?;
    let result = generate(&app, id, GenerationTarget::Setup(project_id), &cancel).await;
    runs.finish(id);
    result.map(|_| ())
}

async fn generate(
    app: &AppHandle,
    id: Uuid,
    target: GenerationTarget,
    cancel: &CancellationToken,
) -> Result<GraphProposal, ProposalError> {
    let read_app = app.clone();
    let prepare = async_runtime::spawn_blocking(move || {
        let store = read_app.state::<AppState>();
        let store = store.lock().map_err(|_| ProposalError::Storage)?;
        let context = match target {
            GenerationTarget::Graph(input) => store.proposal_context(input)?,
            GenerationTarget::Setup(project_id) => store.setup_proposal_context(&project_id)?,
        };
        let profile = store
            .provider_settings()?
            .ok_or(ProviderError::NotConfigured)?;
        drop(store);
        let (config, authorization) = profile.connection(&Keychain)?;
        Ok::<_, ProposalError>((context, config, authorization))
    });
    let (context, config, authorization) = cancel
        .run_until_cancelled(prepare)
        .await
        .ok_or(ProviderError::Cancelled)?
        .map_err(|_| ProposalError::Storage)??;
    let web_sources =
        search_commands::maybe_web_sources(app, &context.question, context.goal.as_deref(), cancel)
            .await;
    let (instructions, data) = context.prompts(web_sources.as_deref());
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
    if let Ok(id) = Uuid::parse_str(&run_id) {
        runs.cancel(id)?;
    }
    Ok(())
}

#[tauri::command]
pub(crate) async fn accept_graph_proposal(
    app: AppHandle,
    input: AcceptProposalInput,
    keep_remaining: Option<bool>,
) -> Result<AcceptProposalResult, ProposalError> {
    async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let mut store = state.lock().map_err(|_| ProposalError::Storage)?;
        if keep_remaining.unwrap_or(false) {
            store.accept_one_suggestion(input)
        } else {
            store.accept_graph_proposal(input)
        }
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn independent_targets_can_overlap_and_cancel_by_run_id() {
        let runs = ProposalRuns::default();
        let project = Uuid::new_v4().to_string();
        let other = Uuid::new_v4().to_string();
        let node = Uuid::new_v4().to_string();
        let sibling = Uuid::new_v4().to_string();
        let id = Uuid::new_v4();
        let first = runs.begin(id, &project, Some(&node)).unwrap();
        let second = runs
            .begin(Uuid::new_v4(), &project, Some(&sibling))
            .unwrap();
        let shared = runs.begin(Uuid::new_v4(), &other, Some(&node)).unwrap();
        assert!(matches!(
            runs.begin(Uuid::new_v4(), &project, Some(&node)),
            Err(ProposalError::InProgress)
        ));
        assert!(matches!(
            runs.begin(id, &other, Some(&sibling)),
            Err(ProposalError::InProgress)
        ));
        runs.cancel(id).unwrap();
        assert!(first.is_cancelled());
        assert!(!second.is_cancelled() && !shared.is_cancelled());
        runs.finish(id);
        let retry = runs.begin(Uuid::new_v4(), &project, Some(&node)).unwrap();
        runs.cancel(id).unwrap();
        assert!(!retry.is_cancelled());
        assert!(matches!(
            runs.begin(Uuid::new_v4(), &project, Some(&sibling)),
            Err(ProposalError::InProgress)
        ));
    }

    #[test]
    fn setup_reserves_only_its_own_project() {
        let runs = ProposalRuns::default();
        let project = Uuid::new_v4().to_string();
        let other = Uuid::new_v4().to_string();
        let node = Uuid::new_v4().to_string();
        let id = Uuid::new_v4();
        let setup = runs.begin(id, &project, None).unwrap();
        assert!(matches!(
            runs.begin(Uuid::new_v4(), &project, None),
            Err(ProposalError::InProgress)
        ));
        assert!(matches!(
            runs.begin(Uuid::new_v4(), &project, Some(&node)),
            Err(ProposalError::InProgress)
        ));
        let graph = runs.begin(Uuid::new_v4(), &other, Some(&node)).unwrap();
        runs.cancel(id).unwrap();
        assert!(setup.is_cancelled() && !graph.is_cancelled());
    }
}
