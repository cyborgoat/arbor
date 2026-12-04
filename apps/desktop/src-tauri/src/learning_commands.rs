use std::sync::Mutex;

use tauri::{AppHandle, Manager, State, async_runtime};
use tokio_util::sync::CancellationToken;
use uuid::Uuid;

use crate::{
    ai::{Keychain, ProviderError},
    commands::AppState,
    learning::{
        AnswerState, AssessAnswerInput, AssessmentFeedback, LearningError, NodeLearning,
        ReviewAssessmentInput, SaveAnswerInput, assessment_schema,
    },
    provider_commands::ProviderRuntime,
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
    let (instructions, data) = context.prompts();
    let output: AssessmentFeedback = app
        .state::<ProviderRuntime>()
        .gateway()?
        .generate_json(
            &config,
            authorization.as_ref(),
            (instructions, &data),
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
pub(crate) fn review_answer_assessment(
    state: State<'_, AppState>,
    input: ReviewAssessmentInput,
) -> Result<(), LearningError> {
    state
        .lock()
        .map_err(|_| LearningError::Storage)?
        .review_assessment(input)
}
