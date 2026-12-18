use tauri::{AppHandle, Manager, State, async_runtime, ipc::Channel};
use tokio_util::sync::CancellationToken;
use uuid::Uuid;

use crate::{
    ai::{Keychain, ProviderError},
    attachments::AttachmentNode,
    commands::AppState,
    learning_runs::LearningRuns,
    provider_commands::ProviderRuntime,
    search_commands,
    study_guides::{
        GenerateStudyGuideInput, StudyGuideAttachment, StudyGuideError, StudyGuideEvent,
        parse_study_guide_output, study_guide_preview, study_guide_schema,
    },
};

#[tauri::command]
pub(crate) async fn generate_node_study_guide(
    app: AppHandle,
    input: GenerateStudyGuideInput,
    on_event: Channel<StudyGuideEvent>,
) -> Result<StudyGuideAttachment, StudyGuideError> {
    let id = Uuid::parse_str(&input.run_id).map_err(|_| StudyGuideError::InvalidReview)?;
    let node = Uuid::parse_str(&input.node_id).map_err(|_| StudyGuideError::NodeNotFound)?;
    let runs = app.state::<LearningRuns>();
    let run = runs.guides.begin(node, id)?;
    generate(&app, &input, &run.cancel, &on_event).await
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
        let profile = store
            .provider_settings()?
            .ok_or(ProviderError::NotConfigured)?;
        let search = store.generation_search_settings();
        drop(store);
        let (config, authorization) = profile.connection(&Keychain)?;
        let search = search.and_then(|settings| settings.connection(&Keychain).ok());
        Ok::<_, StudyGuideError>((context, config, authorization, search))
    });
    let (context, config, authorization, search) = cancel
        .run_until_cancelled(prepare)
        .await
        .ok_or(ProviderError::Cancelled)?
        .map_err(|_| StudyGuideError::Storage)??;

    let web_sources = if let Some((mut settings, key)) = search {
        report(on_event, StudyGuideEvent::SearchingWeb);
        // Optional sources should not hold up the opening explanation.
        settings.timeout_seconds = settings.timeout_seconds.min(5);
        let sources = search_commands::web_sources(
            app,
            (settings, key),
            &context.question,
            context.goal.as_deref(),
            cancel,
        )
        .await;
        let count = sources.as_ref().map_or(0, Vec::len) as u32;
        report(on_event, StudyGuideEvent::WebResultsFound { count });
        sources
    } else {
        None
    };

    report(on_event, StudyGuideEvent::Generating);
    let (instructions, data) = context.prompts(web_sources.as_deref());
    let mut receiving = false;
    let mut previewed = false;
    let mut preview = |text: &str| {
        if text.is_empty() {
            receiving = false;
            previewed = false;
            report(on_event, StudyGuideEvent::Generating);
            return;
        }
        if !receiving {
            receiving = true;
            report(on_event, StudyGuideEvent::Receiving);
        }
        if !previewed && let Some(summary) = study_guide_preview(text) {
            previewed = true;
            report(on_event, StudyGuideEvent::Preview { summary });
        }
    };
    let output = app
        .state::<ProviderRuntime>()
        .gateway()?
        .generate_json_with_preview(
            &config,
            authorization.as_ref(),
            (&instructions, &data, study_guide_schema()),
            cancel,
            parse_study_guide_output,
            Some(&mut preview),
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
        store.add_study_guide(&node, &output.title, &output.markdown)
    })
    .await
    .map_err(|_| StudyGuideError::Storage)?
}

#[tauri::command]
pub(crate) fn cancel_study_guide_generation(
    runs: State<'_, LearningRuns>,
    run_id: String,
) -> Result<(), StudyGuideError> {
    runs.guides
        .cancel(Uuid::parse_str(&run_id).map_err(|_| StudyGuideError::InvalidReview)?)?;
    Ok(())
}
