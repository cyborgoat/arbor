use std::sync::Mutex;

use tauri::{AppHandle, Manager, State, WebviewWindow, async_runtime};
use tauri_plugin_dialog::DialogExt;
use tokio_util::sync::CancellationToken;
use uuid::Uuid;

use crate::{
    ai::{Keychain, ProviderError},
    attachments::ImportFile,
    commands::AppState,
    learning::{
        ANSWER_TEXT_EXTENSIONS, AnswerState, AssessAnswerInput, AssessmentFeedback,
        DeleteAssessmentInput, LearningError, NodeLearning, PickedAnswerText,
        RecordUnknownAnswerInput, SaveAnswerInput, SetManualMasteryInput,
        SetStudyGuideRevealedInput, answer_text_from_bytes, assessment_schema,
    },
    provider_commands::ProviderRuntime,
    search_commands,
};

#[derive(Default)]
pub(crate) struct AssessmentRun(Mutex<Option<(Uuid, CancellationToken)>>);

#[tauri::command]
pub(crate) fn get_node_learning(
    state: State<'_, AppState>,
    node_id: String,
) -> Result<NodeLearning, LearningError> {
    state
        .lock()
        .map_err(|_| LearningError::Storage)?
        .node_learning(&node_id)
}

#[tauri::command]
pub(crate) fn save_node_answer(
    state: State<'_, AppState>,
    input: SaveAnswerInput,
) -> Result<AnswerState, LearningError> {
    state
        .lock()
        .map_err(|_| LearningError::Storage)?
        .save_answer(input)
}

#[tauri::command]
pub(crate) fn record_unknown_answer(
    state: State<'_, AppState>,
    input: RecordUnknownAnswerInput,
) -> Result<NodeLearning, LearningError> {
    state
        .lock()
        .map_err(|_| LearningError::Storage)?
        .record_unknown_answer(input)
}

#[tauri::command]
pub(crate) fn set_study_guide_revealed(
    state: State<'_, AppState>,
    input: SetStudyGuideRevealedInput,
) -> Result<AnswerState, LearningError> {
    state
        .lock()
        .map_err(|_| LearningError::Storage)?
        .set_study_guide_revealed(input)
}

#[tauri::command]
pub(crate) async fn assess_node_answer(
    app: AppHandle,
    input: AssessAnswerInput,
) -> Result<(), LearningError> {
    let id = Uuid::parse_str(&input.run_id).map_err(|_| LearningError::InvalidReview)?;
    let runs = app.state::<AssessmentRun>();
    let cancel = CancellationToken::new();
    {
        let mut active = runs.0.lock().map_err(|_| LearningError::Storage)?;
        if active.is_some() {
            return Err(LearningError::InProgress);
        }
        *active = Some((id, cancel.clone()));
    }
    let result = generate(&app, id, input, &cancel).await;
    *runs.0.lock().map_err(|_| LearningError::Storage)? = None;
    result
}

async fn generate(
    app: &AppHandle,
    id: Uuid,
    input: AssessAnswerInput,
    cancel: &CancellationToken,
) -> Result<(), LearningError> {
    let read_app = app.clone();
    let prepare = async_runtime::spawn_blocking(move || {
        let state = read_app.state::<AppState>();
        let store = state.lock().map_err(|_| LearningError::Storage)?;
        let context = store.assessment_context(&input.node_id, input.answer_revision)?;
        let (config, authorization) = store.provider_connection(&Keychain)?;
        Ok::<_, LearningError>((context, config, authorization))
    });
    let (context, config, authorization) = cancel
        .run_until_cancelled(prepare)
        .await
        .ok_or(ProviderError::Cancelled)?
        .map_err(|_| LearningError::Storage)??;
    let web_sources =
        search_commands::maybe_web_sources(app, &context.question, None, cancel).await;
    let (instructions, data) = context.prompts(web_sources.as_deref());
    let output: AssessmentFeedback = app
        .state::<ProviderRuntime>()
        .gateway()?
        .generate_json(
            &config,
            authorization.as_ref(),
            (&instructions, &data),
            assessment_schema(),
            cancel,
            |output| context.validate(output),
        )
        .await?;

    let stage_app = app.clone();
    let cancel = cancel.clone();
    async_runtime::spawn_blocking(move || {
        let state = stage_app.state::<AppState>();
        let mut store = state.lock().map_err(|_| LearningError::Storage)?;
        if cancel.is_cancelled() {
            return Err(ProviderError::Cancelled.into());
        }
        store.stage_assessment(id, &context, &config.model, output)
    })
    .await
    .map_err(|_| LearningError::Storage)?
}

#[tauri::command]
pub(crate) fn cancel_answer_assessment(
    runs: State<'_, AssessmentRun>,
    run_id: String,
) -> Result<(), LearningError> {
    let active = runs.0.lock().map_err(|_| LearningError::Storage)?;
    if let Some((id, cancel)) = active.as_ref()
        && Uuid::parse_str(&run_id).is_ok_and(|run_id| run_id == *id)
    {
        cancel.cancel();
    }
    Ok(())
}

#[tauri::command]
pub(crate) fn delete_answer_assessment(
    state: State<'_, AppState>,
    input: DeleteAssessmentInput,
) -> Result<(), LearningError> {
    state
        .lock()
        .map_err(|_| LearningError::Storage)?
        .delete_assessment(input)
}

#[tauri::command]
pub(crate) fn set_node_mastery_level(
    state: State<'_, AppState>,
    input: SetManualMasteryInput,
) -> Result<AnswerState, LearningError> {
    state
        .lock()
        .map_err(|_| LearningError::Storage)?
        .set_manual_mastery(input)
}

#[tauri::command]
pub(crate) async fn pick_answer_text_file(
    window: WebviewWindow,
) -> Result<Option<PickedAnswerText>, LearningError> {
    tauri::async_runtime::spawn_blocking(move || {
        let Some(file) = window
            .dialog()
            .file()
            .set_parent(&window)
            .add_filter("Text and Markdown", ANSWER_TEXT_EXTENSIONS)
            .blocking_pick_file()
        else {
            return Ok(None);
        };
        let path = file.into_path().map_err(|_| LearningError::FileRead)?;
        let extension = path
            .extension()
            .and_then(|value| value.to_str())
            .unwrap_or_default()
            .to_ascii_lowercase();
        if !ANSWER_TEXT_EXTENSIONS.contains(&extension.as_str()) {
            return Err(LearningError::UnsupportedFile);
        }
        let file = ImportFile::read(&path).map_err(|error| match error {
            crate::attachments::AttachmentError::TooLarge => LearningError::FileTooLarge,
            crate::attachments::AttachmentError::Unsupported => LearningError::UnsupportedFile,
            _ => LearningError::FileRead,
        })?;
        if file.mime != "text/plain" {
            return Err(LearningError::UnsupportedFile);
        }
        Ok(Some(PickedAnswerText {
            text: answer_text_from_bytes(&file.bytes)?,
        }))
    })
    .await
    .map_err(|_| LearningError::Storage)?
}
