fn main() {
    // Declaring the commands makes them permission-checked: only the local
    // setup page is granted them (capabilities/setup.json); the server's web
    // UI, loaded from the network, can't call into the app.
    tauri_build::try_build(
        tauri_build::Attributes::new()
            .app_manifest(tauri_build::AppManifest::new().commands(&["connect", "current_server"])),
    )
    .expect("failed to run the Tauri build script");
}
