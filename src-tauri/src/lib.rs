use tauri::Manager;
use tauri_plugin_shell::ShellExt;
use std::sync::Mutex;

struct ServerState {
    child: Option<tauri_plugin_shell::process::CommandChild>,
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .setup(|app| {
            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }

            // In production, spawn the node server as a sidecar
            if !cfg!(debug_assertions) {
                let shell = app.handle().shell();

                let resource_dir = app.path()
                    .resource_dir()
                    .expect("Failed to get resource dir");

                let server_script = resource_dir.join("build").join("index.js");
                log::info!("Starting server: {:?}", server_script);

                let (mut rx, child) = shell
                    .command("node")
                    .args([server_script.to_string_lossy().to_string()])
                    .env("PORT", "3210")
                    .env("HOST", "127.0.0.1")
                    .env("ORIGIN", "http://127.0.0.1:3210")
                    .spawn()
                    .expect("Failed to spawn node server");

                // Log server output
                tauri::async_runtime::spawn(async move {
                    use tauri_plugin_shell::process::CommandEvent;
                    while let Some(event) = rx.recv().await {
                        match event {
                            CommandEvent::Stdout(line) => {
                                log::info!("[server] {}", String::from_utf8_lossy(&line));
                            }
                            CommandEvent::Stderr(line) => {
                                log::error!("[server] {}", String::from_utf8_lossy(&line));
                            }
                            CommandEvent::Terminated(status) => {
                                log::info!("[server] terminated: {:?}", status);
                                break;
                            }
                            _ => {}
                        }
                    }
                });

                app.manage(Mutex::new(ServerState { child: Some(child) }));

                // Wait for server to start, then navigate the webview
                let handle = app.handle().clone();
                tauri::async_runtime::spawn(async move {
                    tokio::time::sleep(std::time::Duration::from_secs(2)).await;

                    for _ in 0..30 {
                        if let Ok(resp) = reqwest::get("http://127.0.0.1:3210").await {
                            if resp.status().is_success() || resp.status().is_redirection() {
                                if let Some(window) = handle.get_webview_window("main") {
                                    let _ = window.navigate(
                                        "http://127.0.0.1:3210".parse().unwrap()
                                    );
                                }
                                log::info!("Server ready, navigated to http://127.0.0.1:3210");
                                return;
                            }
                        }
                        tokio::time::sleep(std::time::Duration::from_millis(500)).await;
                    }
                    log::error!("Server failed to start within 17 seconds");
                });
            }

            Ok(())
        })
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::Destroyed = event {
                // Kill the node server when window closes
                if let Some(state) = window.try_state::<Mutex<ServerState>>() {
                    if let Ok(mut state) = state.lock() {
                        if let Some(child) = state.child.take() {
                            let _ = child.kill();
                            log::info!("Node server killed on window close");
                        }
                    }
                }
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
