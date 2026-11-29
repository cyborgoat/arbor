fn main() {
    let manifest = tauri_build::AppManifest::new().commands(&[
        "create_project",
        "list_projects",
        "get_project",
    ]);
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(manifest))
        .expect("build Tauri metadata");
}
