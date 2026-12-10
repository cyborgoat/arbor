use std::sync::Mutex;

use tauri::{AppHandle, Manager, State, async_runtime, ipc::Channel};
use tokio_util::sync::CancellationToken;
use uuid::Uuid;

use crate::{
    ai::{Keychain, ProviderError},
    attachments::AttachmentNode,
    commands::AppState,
    provider_commands::ProviderRuntime,
    search_commands,
    study_guides::{
        GenerateStudyGuideInput, StudyGuideAttachment, StudyGuideError, StudyGuideEvent,
        parse_study_guide_output, study_guide_schema,
    },
};

#[derive(Default)]
pub(crate) struct StudyGuideRun(Mutex<Option<(Uuid, CancellationToken)>>);

#[tauri::command]
pub(crate) async fn generate_node_study_guide(
    app: AppHandle,
    input: GenerateStudyGuideInput,
    on_event: Channel<StudyGuideEvent>,
) -> Result<StudyGuideAttachment, StudyGuideError> {
    let id = Uuid::parse_str(&input.run_id).map_err(|_| StudyGuideError::InvalidReview)?;
    let runs = app.state::<StudyGuideRun>();
    let cancel = CancellationToken::new();
    {
        let mut active = runs.0.lock().map_err(|_| StudyGuideError::Storage)?;
        if active.is_some() {
            return Err(StudyGuideError::InProgress);
        }
        *active = Some((id, cancel.clone()));
    }
    let result = generate(&app, &input, &cancel, &on_event).await;
    *runs.0.lock().map_err(|_| StudyGuideError::Storage)? = None;
    result
}

fn report(on_event: &Channel<StudyGuideEvent>, event: StudyGuideEvent) {
    let _ = on_event.send(event);
}

async fn generate(
    app: &AppHandle,
    input: &GenerateStudyGuideInput,
    cancel: &CancellationToken,
    on_event: &Channel<StudyGuideEvent>,
) -> Result<StudyGuideAttachment, StudyGuideError> {
    report(on_event, StudyGuideEvent::Preparing);

    let read_app = app.clone();
    let project_id = input.project_id.clone();
    let node_id = input.node_id.clone();
    let prepare = async_runtime::spawn_blocking(move || {
        let state = read_app.state::<AppState>();
        let store = state.lock().map_err(|_| StudyGuideError::Storage)?;
        let context = store.study_guide_context(&project_id, &node_id)?;
        let (config, authorization) = store.provider_connection(&Keychain)?;
        let search_enabled = store.search_connection_for_generation(&Keychain).is_some();
        Ok::<_, StudyGuideError>((context, config, authorization, search_enabled))
    });
    let (context, mut config, authorization, search_enabled) = cancel
        .run_until_cancelled(prepare)
        .await
        .ok_or(ProviderError::Cancelled)?
        .map_err(|_| StudyGuideError::Storage)??;
    // Detailed guides often need several minutes even when the profile timeout is lower.
    config.timeout_seconds = config
        .timeout_seconds
        .max(crate::ai::DEFAULT_TIMEOUT_SECONDS);

    let web_sources = if search_enabled {
        report(on_event, StudyGuideEvent::SearchingWeb);
        let sources = search_commands::maybe_web_sources(
            app,
            &context.question,
            context.goal.as_deref(),
            cancel,
        )
        .await;
        let count = sources.as_ref().map_or(0, Vec::len) as u32;
        report(on_event, StudyGuideEvent::WebResultsFound { count });
        // Brief pause so the results-found status is readable before generation starts.
        cancel
            .run_until_cancelled(tokio::time::sleep(std::time::Duration::from_millis(600)))
            .await
            .ok_or(ProviderError::Cancelled)?;
        sources
    } else {
        None
    };

    report(on_event, StudyGuideEvent::Generating);
    let (instructions, data) = context.prompts(web_sources.as_deref());
    let output = app
        .state::<ProviderRuntime>()
        .gateway()?
        .generate_json(
            &config,
            authorization.as_ref(),
            (&instructions, &data),
            study_guide_schema(),
            cancel,
            parse_study_guide_output,
        )
        .await?;

    report(on_event, StudyGuideEvent::WritingFile);
    let write_app = app.clone();
    let node = AttachmentNode {
        project_id: context.project_id,
        node_id: context.node_id,
    };
    let cancel = cancel.clone();
    async_runtime::spawn_blocking(move || {
        let state = write_app.state::<AppState>();
        let mut store = state.lock().map_err(|_| StudyGuideError::Storage)?;
        if cancel.is_cancelled() {
            return Err(ProviderError::Cancelled.into());
        }
        store.upsert_study_guide(&node, &output.title, &output.markdown)
    })
    .await
    .map_err(|_| StudyGuideError::Storage)?
}

#[tauri::command]
pub(crate) fn cancel_study_guide_generation(
    runs: State<'_, StudyGuideRun>,
    run_id: String,
) -> Result<(), StudyGuideError> {
    let active = runs.0.lock().map_err(|_| StudyGuideError::Storage)?;
    if let Some((id, cancel)) = active.as_ref()
        && Uuid::parse_str(&run_id).is_ok_and(|run_id| run_id == *id)
    {
        cancel.cancel();
    }
    Ok(())
}
