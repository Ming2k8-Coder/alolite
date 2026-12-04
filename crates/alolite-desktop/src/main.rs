#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod commands;
mod events;

use std::sync::Arc;

use alolite_core::session::Session;
use alolite_core::{data_dir, logger, CoreEngine};
use commands::{AppCoreState, DeepLinkState};
use events::TauriEventSink;
use tauri::{Emitter, Manager};
use tauri_plugin_deep_link::DeepLinkExt;

fn focus_main_window(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        if let Err(err) = window.unminimize() {
            logger::log_tag(
                "desktop",
                logger::LogLevel::Debug,
                &format!("unminimize main window failed: {err}"),
            );
        }
        if let Err(err) = window.show() {
            logger::log_tag(
                "desktop",
                logger::LogLevel::Debug,
                &format!("show main window failed: {err}"),
            );
        }
        if let Err(err) = window.set_focus() {
            logger::log_tag(
                "desktop",
                logger::LogLevel::Debug,
                &format!("focus main window failed: {err}"),
            );
        }
    }
}

fn dispatch_deep_link_urls(app: &tauri::AppHandle, urls: Vec<String>) {
    if urls.is_empty() {
        return;
    }
    let state = app.state::<DeepLinkState>();
    if !state.is_ready() {
        state.enqueue(urls);
        return;
    }
    if let Err(err) = app.emit("deep-link", &urls) {
        logger::log_tag(
            "desktop",
            logger::LogLevel::Warn,
            &format!("Không thể phát sự kiện deep-link tới UI: {err}"),
        );
    }
}

#[tokio::main(flavor = "multi_thread", worker_threads = 2)]
async fn main() -> anyhow::Result<()> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let is_multi_profile = args.iter().any(|a| {
        a == "--profile"
            || a.starts_with("--profile=")
            || a == "--data-dir"
            || a.starts_with("--data-dir=")
    });
    let paths = data_dir::initialize(&args)?;
    logger::install_panic_hook(paths.crash_log_file());

    let (dump, dump_raw) = logger::parse_http_dump_flags(&args);
    let _log_guard = logger::init_desktop_logging(&args, &paths)?;

    let call_log_path = paths.call_debug_log_file();
    if logger::enable_call_log_from_env(&call_log_path) {
        logger::log_tag(
            "call",
            logger::LogLevel::Info,
            &format!("call debug log: {}", call_log_path.display()),
        );
    }

    let api_port = args
        .iter()
        .position(|a| a == "--api-port")
        .and_then(|i| args.get(i + 1))
        .and_then(|v| v.parse::<u16>().ok())
        .or_else(|| {
            std::env::var("ALOLITE_API_PORT")
                .ok()
                .and_then(|v| v.parse::<u16>().ok())
        });

    let session = Session::new(paths, dump, dump_raw)?;

    let mut builder = tauri::Builder::default();
    if !is_multi_profile {
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, _argv, _cwd| {
            focus_main_window(app);
        }));
    }

    builder
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .setup(move |app| {
            app.manage(DeepLinkState::default());

            #[cfg(any(target_os = "linux", windows))]
            if let Err(err) = app.deep_link().register_all() {
                logger::log_tag(
                    "desktop",
                    logger::LogLevel::Warn,
                    &format!("Không thể đăng ký deep-link zalo://: {err}"),
                );
            }

            if let Ok(Some(urls)) = app.deep_link().get_current() {
                let initial: Vec<String> = urls
                    .into_iter()
                    .map(|u| u.to_string())
                    .filter(|u| !u.is_empty())
                    .collect();
                if !initial.is_empty() {
                    app.state::<DeepLinkState>().enqueue(initial);
                }
            }

            let handle = app.handle().clone();
            app.deep_link().on_open_url(move |event| {
                focus_main_window(&handle);
                let urls: Vec<String> = event
                    .urls()
                    .into_iter()
                    .map(|u| u.to_string())
                    .filter(|u| !u.is_empty())
                    .collect();
                dispatch_deep_link_urls(&handle, urls);
            });

            let sink = Arc::new(TauriEventSink {
                app: app.handle().clone(),
            });
            let engine = CoreEngine::builder(session).sink(sink).build();
            engine.start_background_loops(api_port);
            app.manage(AppCoreState { engine });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::dispatch_command,
            commands::bootstrap_state,
            commands::get_saved_accounts,
            commands::save_settings,
            commands::import_local_history,
            commands::auto_detect_import_history,
            commands::export_custom_stickers_tpl,
            commands::export_diagnostic_report,
            commands::open_diagnostics_dir,
            commands::get_autoreply_rules,
            commands::get_dev_diagnostics,
            commands::list_audio_devices,
            commands::open_path_in_os,
            commands::spawn_multi_profile,
            commands::take_pending_deep_links,
        ])
        .run(tauri::generate_context!())
        .map_err(|e| anyhow::anyhow!("Không thể khởi chạy AloLite Tauri: {e}"))?;

    Ok(())
}
