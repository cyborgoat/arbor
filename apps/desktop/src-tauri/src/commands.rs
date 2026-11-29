use std::sync::{Mutex, MutexGuard};

use tauri::State;

use crate::{
    projects::{CreateProjectInput, Project, ProjectError, ProjectSummary},
    storage::ProjectStore,
};

pub type AppState = Mutex<ProjectStore>;

fn lock(state: &AppState) -> Result<MutexGuard<'_, ProjectStore>, ProjectError> {
    state.lock().map_err(|_| ProjectError::Storage)
}

#[tauri::command]
pub fn create_project(
    state: State<'_, AppState>,
    input: CreateProjectInput,
) -> Result<Project, ProjectError> {
    lock(&state)?.create(input)
}

#[tauri::command]
pub fn list_projects(state: State<'_, AppState>) -> Result<Vec<ProjectSummary>, ProjectError> {
    lock(&state)?.list()
}

#[tauri::command]
pub fn get_project(state: State<'_, AppState>, id: String) -> Result<Project, ProjectError> {
    lock(&state)?.get(&id)
}
