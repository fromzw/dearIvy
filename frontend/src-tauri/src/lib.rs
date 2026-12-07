mod quiet;

/// The desktop app is a native window around the same React build as the web app.
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![quiet::set_quiet])
        .build(tauri::generate_context!())
        .expect("error while building DearIvy")
        .run(|_app, event| {
            if let tauri::RunEvent::Exit = event {
                quiet::restore();
            }
        });
}
