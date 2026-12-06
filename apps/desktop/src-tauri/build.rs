fn main() {
    let manifest = tauri_build::AppManifest::new().commands(&[
        "create_project",
        "list_projects",
        "get_project",
        "get_project_setup",
        "finish_project_setup",
        "get_graph",
        "create_node",
        "update_node",
        "update_node_position",
        "save_graph_layout",
        "delete_node",
        "create_edge",
        "delete_edge",
        "get_provider_settings",
        "save_provider_settings",
        "start_provider_test",
        "cancel_provider_test",
        "start_graph_proposal",
        "start_setup_questions",
        "cancel_graph_proposal",
        "accept_graph_proposal",
        "discard_graph_proposal",
        "get_node_learning",
        "save_node_answer",
        "assess_node_answer",
        "cancel_answer_assessment",
        "review_answer_assessment",
    ]);
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(manifest))
        .expect("build Tauri metadata");
}
