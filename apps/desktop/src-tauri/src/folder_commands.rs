use std::{path::PathBuf, sync::Mutex};

use tauri::{Manager, State, WebviewWindow};
use tauri_plugin_dialog::DialogExt;

use crate::{
    commands::AppState,
    storage::folder::{self, SyncReport},
};

#[derive(Default)]
pub(crate) struct FolderLock(Mutex<()>);

#[tauri::command]
pub(crate) fn get_project_folder(state: State<'_, AppState>) -> Result<Option<String>, String> {
    folder::directory(&state).map_err(|e| e.to_string())
}

async fn run<T: Send + 'static>(
    window: WebviewWindow,
    job: impl FnOnce(&WebviewWindow, &AppState) -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let lock = window.state::<FolderLock>();
        let _guard = lock.0.lock().map_err(|_| "Project folder is busy.")?;
        job(&window, &window.state::<AppState>())
    })
    .await
    .map_err(|_| "Couldn’t access the project folder.")?
}

#[tauri::command]
pub(crate) async fn choose_project_folder(window: WebviewWindow) -> Result<Option<String>, String> {
    // The renderer can never supply a filesystem path.
    let picker = window.clone();
    let selected = tauri::async_runtime::spawn_blocking(move || {
        picker
            .dialog()
            .file()
            .set_parent(&picker)
            .set_title("Choose a folder for Arbor projects")
            .blocking_pick_folder()
    })
    .await
    .map_err(|_| "Couldn’t open the folder picker.")?;
    run(window, move |window, state| {
        if let Some(selected) = selected {
            let path = selected.into_path().map_err(|_| "Choose a local folder.")?;
            let private = window
                .path()
                .app_data_dir()
                .map_err(|_| "Missing app data directory.")?;
            folder::choose(state, &path, &private).map_err(|e| e.to_string())?;
        }
        folder::directory(state).map_err(|e| e.to_string())
    })
    .await
}

#[tauri::command]
pub(crate) async fn disconnect_project_folder(window: WebviewWindow) -> Result<(), String> {
    run(window, |_, state| {
        folder::disconnect(state).map_err(|e| e.to_string())
    })
    .await
}

#[tauri::command]
pub(crate) async fn sync_project_folder(
    window: WebviewWindow,
    editing_node: Option<String>,
) -> Result<SyncReport, String> {
    run(window, move |_, state| {
        folder::sync(state, editing_node.as_deref()).map_err(|e| e.to_string())
    })
    .await
}

#[tauri::command]
pub(crate) async fn open_project_folder(window: WebviewWindow) -> Result<(), String> {
    run(window, |_, state| {
        let path = PathBuf::from(
            folder::directory(state)
                .map_err(|e| e.to_string())?
                .ok_or("Choose a project folder first.")?,
        );
        folder::check_root(&path).map_err(|e| e.to_string())?;
        #[cfg(target_os = "macos")]
        let program = "open";
        #[cfg(target_os = "windows")]
        let program = "explorer.exe";
        #[cfg(not(any(target_os = "macos", target_os = "windows")))]
        let program = "xdg-open";
        std::process::Command::new(program)
            .arg(path)
            .status()
            .ok()
            .filter(|s| s.success())
            .ok_or("Couldn’t open the project folder.")?;
        Ok(())
    })
    .await
}
