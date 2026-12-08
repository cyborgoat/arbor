use std::sync::{Mutex, MutexGuard};

use tauri::State;

use crate::{
    graph::{
        CreateEdgeInput, CreateLinkedNodeInput, Edge, GraphError, Node, ProjectGraph,
        SaveGraphLayoutInput, UpdateNodeInput, UpdateNodePositionInput,
    },
    projects::{CreateProjectInput, Project, ProjectError, ProjectSummary, UpdateProjectInput},
    setup::ProjectSetup,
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
    guided: Option<bool>,
) -> Result<Project, ProjectError> {
    lock(&state)?.create(input, guided.unwrap_or_default())
}

#[tauri::command]
pub fn list_projects(state: State<'_, AppState>) -> Result<Vec<ProjectSummary>, ProjectError> {
    lock(&state)?.list()
}

#[tauri::command]
pub fn get_project(state: State<'_, AppState>, id: String) -> Result<Project, ProjectError> {
    lock(&state)?.get(&id)
}

#[tauri::command]
pub fn update_project(
    state: State<'_, AppState>,
    input: UpdateProjectInput,
) -> Result<Project, ProjectError> {
    lock(&state)?.update_project(input)
}

#[tauri::command]
pub fn set_project_pinned(
    state: State<'_, AppState>,
    id: String,
    pinned: bool,
) -> Result<ProjectSummary, ProjectError> {
    lock(&state)?.set_project_pinned(&id, pinned)
}

#[tauri::command]
pub fn delete_project(state: State<'_, AppState>, id: String) -> Result<(), ProjectError> {
    lock(&state)?.delete_project(&id)
}

#[tauri::command]
pub(crate) fn get_project_setup(
    state: State<'_, AppState>,
    project_id: String,
) -> Result<ProjectSetup, ProjectError> {
    lock(&state)?.get_project_setup(&project_id)
}

#[tauri::command]
pub(crate) fn finish_project_setup(
    state: State<'_, AppState>,
    project_id: String,
    manual: bool,
) -> Result<Project, ProjectError> {
    lock(&state)?.finish_project_setup(&project_id, manual)
}

#[tauri::command]
pub fn get_graph(
    state: State<'_, AppState>,
    project_id: String,
) -> Result<ProjectGraph, GraphError> {
    lock(&state)
        .map_err(|_| GraphError::Storage)?
        .get_graph(&project_id)
}

#[tauri::command]
pub fn create_node(
    state: State<'_, AppState>,
    input: CreateLinkedNodeInput,
) -> Result<Node, GraphError> {
    lock(&state)
        .map_err(|_| GraphError::Storage)?
        .create_linked_node(input)
}

#[tauri::command]
pub fn update_node(state: State<'_, AppState>, input: UpdateNodeInput) -> Result<Node, GraphError> {
    lock(&state)
        .map_err(|_| GraphError::Storage)?
        .update_node(input)
}

#[tauri::command]
pub fn update_node_position(
    state: State<'_, AppState>,
    input: UpdateNodePositionInput,
) -> Result<(), GraphError> {
    lock(&state)
        .map_err(|_| GraphError::Storage)?
        .update_node_position(input)
}

#[tauri::command]
pub fn save_graph_layout(
    state: State<'_, AppState>,
    input: SaveGraphLayoutInput,
) -> Result<(), GraphError> {
    lock(&state)
        .map_err(|_| GraphError::Storage)?
        .save_graph_layout(input)
}

#[tauri::command]
pub fn delete_node(
    state: State<'_, AppState>,
    project_id: String,
    node_id: String,
) -> Result<(), GraphError> {
    lock(&state)
        .map_err(|_| GraphError::Storage)?
        .delete_node(&project_id, &node_id)
}

#[tauri::command]
pub fn create_edge(state: State<'_, AppState>, input: CreateEdgeInput) -> Result<Edge, GraphError> {
    lock(&state)
        .map_err(|_| GraphError::Storage)?
        .create_edge(input)
}

#[tauri::command]
pub fn delete_edge(
    state: State<'_, AppState>,
    project_id: String,
    edge_id: String,
) -> Result<(), GraphError> {
    lock(&state)
        .map_err(|_| GraphError::Storage)?
        .delete_edge(&project_id, &edge_id)
}
