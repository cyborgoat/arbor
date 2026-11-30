#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod commands;
mod graph;
mod projects;
mod storage;

use std::{fs, sync::Mutex};
use tauri::Manager;

fn main() {
    tauri::Builder::default()
        .setup(|app| {
            let data_directory = app.path().app_data_dir()?;
            fs::create_dir_all(&data_directory)?;
            let store = storage::ProjectStore::open(&data_directory.join("arbor.sqlite3"))?;
            app.manage(Mutex::new(store));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::create_project,
            commands::list_projects,
            commands::get_project,
            commands::get_graph,
            commands::create_node,
            commands::update_node,
            commands::update_node_position,
            commands::delete_node,
            commands::create_edge,
            commands::delete_edge
        ])
        .run(tauri::generate_context!())
        .expect("start Arbor");
}
