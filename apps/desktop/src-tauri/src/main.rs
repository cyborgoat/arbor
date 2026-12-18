#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod ai;
mod attachment_commands;
mod attachments;
mod bundle_commands;
mod commands;
mod folder_commands;
mod graph;
#[cfg(test)]
mod ipc_contracts;
mod learning;
mod learning_commands;
mod project_bundle;
mod projects;
mod proposal_commands;
mod proposals;
mod provider_commands;
mod search;
mod search_commands;
mod setup;
mod storage;
mod study_guide_commands;
mod study_guides;

use std::{fs, sync::Mutex};
use tauri::Manager;

fn main() {
    let builder = tauri::Builder::default().plugin(tauri_plugin_dialog::init());
    #[cfg(target_os = "macos")]
    let builder = builder
        .menu(|app| {
            use tauri::menu::{Menu, MenuItem, MenuItemKind};

            let menu = Menu::default(app)?;
            // Route the macOS Quit shortcut through the same close request as the window button.
            if let Some(MenuItemKind::Submenu(app_menu)) = menu.items()?.first()
                && let Some(default_quit) = app_menu.items()?.last()
            {
                let quit = MenuItem::with_id(app, "arbor-quit", "Quit Arbor", true, Some("Cmd+Q"))?;
                app_menu.remove(default_quit)?;
                app_menu.append(&quit)?;
            }
            Ok(menu)
        })
        .on_menu_event(|app, event| {
            if event.id() == "arbor-quit"
                && let Some(window) = app.get_webview_window("main")
            {
                let _ = window.close();
            }
        });

    builder
        .setup(|app| {
            let data_directory = app.path().app_data_dir()?;
            fs::create_dir_all(&data_directory)?;
            let store = storage::ProjectStore::open(&data_directory.join("arbor.sqlite3"))?;
            app.manage(Mutex::new(store));
            app.manage(folder_commands::FolderLock::default());
            app.manage(bundle_commands::PendingBundleImport::default());
            app.manage(provider_commands::ProviderRuntime::default());
            app.manage(search_commands::SearchRuntime::default());
            app.manage(proposal_commands::ProposalRuns::default());
            app.manage(learning_commands::AssessmentRun::default());
            app.manage(study_guide_commands::StudyGuideRuns::default());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            folder_commands::get_project_folder,
            folder_commands::choose_project_folder,
            folder_commands::disconnect_project_folder,
            folder_commands::sync_project_folder,
            folder_commands::open_project_folder,
            commands::create_project,
            commands::list_projects,
            commands::get_project,
            commands::update_project,
            commands::set_project_pinned,
            commands::delete_project,
            bundle_commands::export_project_bundle,
            bundle_commands::import_project_bundle,
            bundle_commands::resolve_project_bundle_import,
            commands::get_project_setup,
            commands::finish_project_setup,
            commands::get_graph,
            commands::create_node,
            commands::update_node,
            commands::update_node_position,
            commands::save_graph_layout,
            commands::delete_node,
            commands::create_edge,
            commands::delete_edge,
            provider_commands::get_provider_settings,
            provider_commands::list_provider_profiles,
            provider_commands::save_provider_settings,
            provider_commands::activate_provider_profile,
            provider_commands::delete_provider_profile,
            provider_commands::start_provider_test,
            provider_commands::cancel_provider_test,
            search_commands::get_search_settings,
            search_commands::save_search_settings,
            search_commands::test_web_search,
            proposal_commands::start_graph_proposal,
            proposal_commands::start_setup_questions,
            proposal_commands::cancel_graph_proposal,
            proposal_commands::accept_graph_proposal,
            proposal_commands::discard_graph_proposal,
            learning_commands::get_node_learning,
            learning_commands::save_node_answer,
            learning_commands::record_unknown_answer,
            learning_commands::assess_node_answer,
            learning_commands::cancel_answer_assessment,
            learning_commands::delete_answer_assessment,
            learning_commands::set_node_mastery_level,
            learning_commands::set_study_guide_revealed,
            learning_commands::pick_answer_text_file,
            attachment_commands::list_node_attachments,
            attachment_commands::list_project_materials,
            attachment_commands::attach_node_file,
            attachment_commands::create_node_markdown_note,
            attachment_commands::update_node_attachment,
            attachment_commands::read_node_attachment,
            attachment_commands::save_node_attachment,
            attachment_commands::move_node_attachment,
            attachment_commands::remove_node_attachment,
            study_guide_commands::generate_node_study_guide,
            study_guide_commands::cancel_study_guide_generation,
        ])
        .run(tauri::generate_context!())
        .expect("start Arbor");
}
