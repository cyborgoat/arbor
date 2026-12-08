use std::sync::{Mutex, TryLockError};

use tauri::{Manager, WebviewWindow};
use tauri_plugin_dialog::DialogExt;
use uuid::Uuid;

use crate::{
    attachments::sanitize_filename,
    commands::AppState,
    project_bundle::{BundleError, BundleImportChoice, BundleImportResult, StagedBundle},
    projects::{Project, ProjectError},
    storage::bundle::{ImportDestination, ImportOutcome},
};

const FILTER: &str = "Arbor project bundle";
const EXTENSION: &str = "arbor";

#[derive(Default)]
pub(crate) struct PendingBundleImport(Mutex<Option<PendingImport>>);

struct PendingImport {
    token: Uuid,
    root_node_id: String,
    bundle: StagedBundle,
}

fn lock_error<T>(error: TryLockError<T>) -> BundleError {
    match error {
        TryLockError::WouldBlock => BundleError::Busy,
        TryLockError::Poisoned(_) => BundleError::Storage,
    }
}

#[tauri::command]
pub(crate) async fn export_project_bundle(
    window: WebviewWindow,
    id: String,
) -> Result<bool, BundleError> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = window.state::<AppState>();
        let title = state
            .lock()
            .map_err(|_| BundleError::Storage)?
            .get(&id)
            .map_err(|error| match error {
                ProjectError::NotFound => BundleError::NotFound,
                _ => BundleError::Storage,
            })?
            .title;
        let filename = format!("{}.{EXTENSION}", sanitize_filename(&title));
        let Some(file) = window
            .dialog()
            .file()
            .set_parent(&window)
            .add_filter(FILTER, &[EXTENSION])
            .set_file_name(filename)
            .blocking_save_file()
        else {
            return Ok(false);
        };
        let path = file.into_path().map_err(|_| BundleError::Write)?;
        if !path
            .extension()
            .is_some_and(|extension| extension.eq_ignore_ascii_case(EXTENSION))
        {
            return Err(BundleError::Write);
        }
        let folder = path
            .parent()
            .ok_or(BundleError::Write)?
            .canonicalize()
            .map_err(|_| BundleError::Write)?;
        let name = path.file_name().ok_or(BundleError::Write)?;
        let app_data = window
            .path()
            .app_data_dir()
            .map_err(|_| BundleError::Write)?
            .canonicalize()
            .map_err(|_| BundleError::Write)?;
        if folder.starts_with(app_data) {
            return Err(BundleError::Write);
        }

        let mut temporary =
            tempfile::NamedTempFile::new_in(&folder).map_err(|_| BundleError::Write)?;
        state
            .lock()
            .map_err(|_| BundleError::Storage)?
            .export_bundle(&id, temporary.as_file_mut())?;
        temporary
            .as_file()
            .sync_all()
            .map_err(|_| BundleError::Write)?;
        temporary
            .persist(folder.join(name))
            .map_err(|_| BundleError::Write)?;
        Ok(true)
    })
    .await
    .map_err(|_| BundleError::Storage)?
}

#[tauri::command]
pub(crate) async fn import_project_bundle(
    window: WebviewWindow,
) -> Result<Option<BundleImportResult>, BundleError> {
    tauri::async_runtime::spawn_blocking(move || {
        let session = window.state::<PendingBundleImport>();
        let mut pending = session.0.try_lock().map_err(lock_error)?;
        // A new picker supersedes a staged import left behind by a closed page.
        *pending = None;
        let Some(file) = window
            .dialog()
            .file()
            .set_parent(&window)
            .add_filter(FILTER, &[EXTENSION])
            .blocking_pick_file()
        else {
            return Ok(None);
        };
        let path = file.into_path().map_err(|_| BundleError::Read)?;
        let mut bundle = StagedBundle::open(&path)?;
        let state = window.state::<AppState>();
        let outcome = state
            .lock()
            .map_err(|_| BundleError::Storage)?
            .import_bundle(&mut bundle, ImportDestination::Original)?;
        match outcome {
            ImportOutcome::Imported(project) => Ok(Some(BundleImportResult::Imported { project })),
            ImportOutcome::Conflict {
                title,
                root_node_id,
            } => {
                let token = Uuid::new_v4();
                *pending = Some(PendingImport {
                    token,
                    root_node_id,
                    bundle,
                });
                Ok(Some(BundleImportResult::Conflict {
                    token: token.to_string(),
                    existing_title: title,
                }))
            }
        }
    })
    .await
    .map_err(|_| BundleError::Storage)?
}

#[tauri::command]
pub(crate) async fn resolve_project_bundle_import(
    window: WebviewWindow,
    token: String,
    choice: BundleImportChoice,
) -> Result<Option<Project>, BundleError> {
    tauri::async_runtime::spawn_blocking(move || {
        let token = Uuid::parse_str(&token).map_err(|_| BundleError::ImportExpired)?;
        let session = window.state::<PendingBundleImport>();
        let mut pending = session.0.try_lock().map_err(lock_error)?;
        if pending.as_ref().is_none_or(|import| import.token != token) {
            return Err(BundleError::ImportExpired);
        }
        let PendingImport {
            mut bundle,
            root_node_id,
            ..
        } = pending.take().ok_or(BundleError::ImportExpired)?;
        let destination = match choice {
            BundleImportChoice::Cancel => return Ok(None),
            BundleImportChoice::KeepBoth => ImportDestination::Copy,
            BundleImportChoice::Replace => ImportDestination::Replace {
                expected_root: &root_node_id,
            },
        };
        let state = window.state::<AppState>();
        let outcome = state
            .lock()
            .map_err(|_| BundleError::Storage)?
            .import_bundle(&mut bundle, destination)?;
        match outcome {
            ImportOutcome::Imported(project) => Ok(Some(project)),
            ImportOutcome::Conflict { .. } => Err(BundleError::ProjectChanged),
        }
    })
    .await
    .map_err(|_| BundleError::Storage)?
}
