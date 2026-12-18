use tauri::{Manager, State, WebviewWindow, ipc::Response};
use tauri_plugin_dialog::DialogExt;

use crate::{
    attachments::{
        Attachment, AttachmentError, AttachmentNode, AttachmentRef, EXTENSIONS, ImportFile,
        ProjectMaterial, UpdateAttachmentInput, save_copy,
    },
    commands::AppState,
};

#[tauri::command]
pub(crate) async fn list_project_materials(
    window: WebviewWindow,
    project_id: String,
) -> Result<Vec<ProjectMaterial>, AttachmentError> {
    tauri::async_runtime::spawn_blocking(move || {
        window
            .state::<AppState>()
            .lock()
            .map_err(|_| AttachmentError::Storage)?
            .list_project_materials(&project_id)
    })
    .await
    .map_err(|_| AttachmentError::Storage)?
}

#[tauri::command]
pub(crate) fn list_node_attachments(
    state: State<'_, AppState>,
    node: AttachmentNode,
) -> Result<Vec<Attachment>, AttachmentError> {
    state
        .lock()
        .map_err(|_| AttachmentError::Storage)?
        .list_attachments(&node)
}

#[tauri::command]
pub(crate) async fn attach_node_file(
    window: WebviewWindow,
    node: AttachmentNode,
) -> Result<Option<Attachment>, AttachmentError> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = window.state::<AppState>();
        state
            .lock()
            .map_err(|_| AttachmentError::Storage)?
            .require_attachment_node(&node)?;
        let Some(file) = window
            .dialog()
            .file()
            .set_parent(&window)
            .add_filter("Text, images, and PDF", EXTENSIONS)
            .blocking_pick_file()
        else {
            return Ok(None);
        };
        let path = file.into_path().map_err(|_| AttachmentError::Read)?;
        let file = ImportFile::read(&path)?;
        state
            .lock()
            .map_err(|_| AttachmentError::Storage)?
            .add_attachment(&node, file)
            .map(Some)
    })
    .await
    .map_err(|_| AttachmentError::Storage)?
}

#[tauri::command]
pub(crate) fn create_node_markdown_note(
    state: State<'_, AppState>,
    node: AttachmentNode,
) -> Result<Attachment, AttachmentError> {
    state
        .lock()
        .map_err(|_| AttachmentError::Storage)?
        .create_markdown_note(&node)
}

#[tauri::command]
pub(crate) fn update_node_attachment(
    state: State<'_, AppState>,
    input: UpdateAttachmentInput,
) -> Result<Attachment, AttachmentError> {
    state
        .lock()
        .map_err(|_| AttachmentError::Storage)?
        .update_attachment(&input.item, &input.content, input.filename.as_deref())
}

#[tauri::command]
pub(crate) fn read_node_attachment(
    state: State<'_, AppState>,
    item: AttachmentRef,
) -> Result<Response, AttachmentError> {
    let bytes = state
        .lock()
        .map_err(|_| AttachmentError::Storage)?
        .attachment_bytes(&item)?;
    Ok(Response::new(bytes))
}

#[tauri::command]
pub(crate) async fn save_node_attachment(
    window: WebviewWindow,
    item: AttachmentRef,
) -> Result<bool, AttachmentError> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = window.state::<AppState>();
        let filename = state
            .lock()
            .map_err(|_| AttachmentError::Storage)?
            .attachment_filename(&item)?;
        let Some(file) = window
            .dialog()
            .file()
            .set_parent(&window)
            .set_file_name(filename)
            .blocking_save_file()
        else {
            return Ok(false);
        };
        let path = file.into_path().map_err(|_| AttachmentError::Write)?;
        let folder = path
            .parent()
            .ok_or(AttachmentError::Write)?
            .canonicalize()
            .map_err(|_| AttachmentError::Write)?;
        let app_data = window
            .path()
            .app_data_dir()
            .map_err(|_| AttachmentError::Write)?
            .canonicalize()
            .map_err(|_| AttachmentError::Write)?;
        if folder.starts_with(app_data) {
            return Err(AttachmentError::Write);
        }
        let bytes = state
            .lock()
            .map_err(|_| AttachmentError::Storage)?
            .attachment_bytes(&item)?;
        save_copy(&path, &bytes)?;
        Ok(true)
    })
    .await
    .map_err(|_| AttachmentError::Storage)?
}

#[tauri::command]
pub(crate) fn move_node_attachment(
    state: State<'_, AppState>,
    item: AttachmentRef,
    destination_node_id: String,
) -> Result<Attachment, AttachmentError> {
    state
        .lock()
        .map_err(|_| AttachmentError::Storage)?
        .move_attachment(&item, &destination_node_id)
}

#[tauri::command]
pub(crate) fn remove_node_attachment(
    state: State<'_, AppState>,
    item: AttachmentRef,
) -> Result<(), AttachmentError> {
    state
        .lock()
        .map_err(|_| AttachmentError::Storage)?
        .remove_attachment(&item)
}
