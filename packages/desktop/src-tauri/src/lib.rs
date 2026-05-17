mod ipc;
mod state;

pub use state::AppState;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .manage(AppState::new())
        .invoke_handler(tauri::generate_handler![
            ipc::get_agents,
            ipc::get_tasks,
            ipc::get_projects,
            ipc::create_agent,
            ipc::update_agent,
            ipc::delete_agent,
            ipc::create_task,
            ipc::update_task,
            ipc::cancel_task,
            ipc::get_logs,
            ipc::get_settings,
            ipc::update_settings,
            ipc::emit_test_event,
            ipc::run_task,
            ipc::get_project_root,
        ])
        .setup(|app| {
            // Start background event simulation
            let app_handle = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                state::start_event_loop(app_handle).await;
            });
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
