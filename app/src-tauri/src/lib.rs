#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    biovault_tauri::builder()
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
