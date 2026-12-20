mod assistant;
mod capture;
mod hotkeys;
mod images;
mod overlay;
mod remote;
mod store;
mod voice;
mod vosk;

use std::sync::atomic::{AtomicBool, Ordering};

use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, Runtime, WindowEvent};
use tauri_plugin_window_state::StateFlags;

pub fn show_window<R: Runtime>(app: &AppHandle<R>, label: &str) {
    if let Some(w) = app.get_webview_window(label) {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}

pub fn toggle_window<R: Runtime>(app: &AppHandle<R>, label: &str) {
    if let Some(w) = app.get_webview_window(label) {
        let visible = w.is_visible().unwrap_or(false) && !w.is_minimized().unwrap_or(false);
        if visible {
            let _ = w.hide();
        } else {
            show_window(app, label);
        }
    }
}

#[link(name = "user32")]
extern "system" {
    fn ShowWindow(hwnd: *mut std::ffi::c_void, cmd: i32) -> i32;
}
const SW_SHOWNOACTIVATE: i32 = 4;

/// The prompter has no taskbar button and no minimise button, so if something else
/// minimises it (some apps do while they open or close full screen) it would be stuck as
/// a tiny bar in a corner. Put it back without taking focus from the app in front.
fn restore_prompter<R: Runtime>(window: &tauri::Window<R>) {
    let w = window.clone();
    let _ = window.run_on_main_thread(move || {
        if let Ok(hwnd) = w.hwnd() {
            unsafe { ShowWindow(hwnd.0 as *mut std::ffi::c_void, SW_SHOWNOACTIVATE) };
        }
        // Lets the window library re-read the state, so it doesn't think it's still minimised.
        let _ = w.unminimize();
    });
}

#[tauri::command]
fn wake_prompter(app: AppHandle) -> Result<(), String> {
    let w = app.get_webview_window("prompter").ok_or("No prompter window")?;
    overlay::refresh(&w).map_err(|e| e.to_string())
}

#[tauri::command]
fn quit_app(app: AppHandle) {
    voice::stop_all(&app);
    remote::shutdown(&app);
    app.exit(0);
}

/// Whether the windows are kept off the taskbar, so a full-screen recording
/// doesn't show a taskbar button for the app. Matches `skipTaskbar` in tauri.conf.json.
pub struct TaskbarHidden(pub AtomicBool);

#[tauri::command]
fn set_taskbar_hidden(app: AppHandle, hidden: bool) -> Result<(), String> {
    app.state::<TaskbarHidden>().0.store(hidden, Ordering::SeqCst);
    for label in ["main", "prompter"] {
        if let Some(w) = app.get_webview_window(label) {
            w.set_skip_taskbar(hidden).map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

pub const REPO_URL: &str = "https://github.com/JanithaIllankoon/ghost-in-the-script";

/// Opens the project's GitHub page in the default browser. The URL is fixed on purpose:
/// the page can't ask this command to open anything else.
#[tauri::command]
fn open_github(app: AppHandle) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    app.opener().open_url(REPO_URL, None::<&str>).map_err(|e| e.to_string())
}

/// Opens Settings, Bluetooth & devices, Cameras, where Windows can let several apps share one camera.
/// The address is fixed here, so the page can't open anything else.
#[tauri::command]
fn open_camera_settings(app: AppHandle) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    app.opener().open_url("ms-settings:camera", None::<&str>).map_err(|e| e.to_string())
}

#[tauri::command]
fn run_action(app: AppHandle, action: String) {
    hotkeys::run_action(&app, &action);
}

/// Puts the prompter at the top centre of the main screen, under a typical webcam.
pub fn move_prompter_top_centre<R: Runtime>(app: &AppHandle<R>) {
    let Some(w) = app.get_webview_window("prompter") else { return };
    if let (Ok(Some(monitor)), Ok(size)) = (w.primary_monitor(), w.outer_size()) {
        let m = monitor.size();
        let pos = monitor.position();
        let x = pos.x + (m.width as i32 - size.width as i32) / 2;
        let y = pos.y + 16;
        let _ = w.set_position(PhysicalPosition::new(x, y));
    }
}

/// Saved window sizes and positions. Renamed when the default layout changes, so every
/// install starts once from the new default instead of an old saved size.
const WINDOW_STATE_FILE: &str = ".window-state-v2.json";

/// A square in the middle of the main screen, big enough to read at a glance.
/// A wide prompter in the middle of the screen: about three quarters of its width and height,
/// centred in the area above the taskbar.
fn place_prompter_centre(app: &AppHandle) {
    let Some(w) = app.get_webview_window("prompter") else { return };
    if let Ok(Some(monitor)) = w.primary_monitor() {
        let area = monitor.work_area();
        let (aw, ah) = (area.size.width as f64, area.size.height as f64);
        let width = (aw * 0.77) as u32;
        let height = (ah * 0.72) as u32;
        let _ = w.set_size(PhysicalSize::new(width, height));
        let x = area.position.x + (aw as i32 - width as i32) / 2;
        let y = area.position.y + (ah as i32 - height as i32) / 2;
        let _ = w.set_position(PhysicalPosition::new(x, y));
    }
}

/// First launch only (no saved window positions yet).
fn place_prompter_first_run(app: &AppHandle) {
    let state_file = app.path().app_config_dir().map(|d| d.join(WINDOW_STATE_FILE));
    if !matches!(state_file, Ok(ref p) if p.exists()) {
        place_prompter_centre(app);
    }
}

fn build_tray(app: &tauri::App) -> tauri::Result<()> {
    let show = MenuItem::with_id(app, "show", "Show The Main Window", true, None::<&str>)?;
    let prompter = MenuItem::with_id(app, "prompter", "Show / Hide The Prompter", true, None::<&str>)?;
    let play = MenuItem::with_id(app, "play", "Play / Pause", true, None::<&str>)?;
    let sep1 = PredefinedMenuItem::separator(app)?;
    let through = MenuItem::with_id(app, "through-off", "Turn Off Click Through", true, None::<&str>)?;
    let centre = MenuItem::with_id(app, "centre", "Move The Prompter To The Top Centre", true, None::<&str>)?;
    let sep2 = PredefinedMenuItem::separator(app)?;
    let quit = MenuItem::with_id(app, "quit", "Quit Ghost In The Script", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&show, &prompter, &play, &sep1, &through, &centre, &sep2, &quit])?;

    let mut builder = TrayIconBuilder::with_id("tray")
        .tooltip("Ghost In The Script
Click to open. Right-click for more.")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "show" => show_window(app, "main"),
            "prompter" => toggle_window(app, "prompter"),
            "play" => hotkeys::run_action(app, "play-pause"),
            "through-off" => hotkeys::run_action(app, "click-through-off"),
            "centre" => {
                move_prompter_top_centre(app);
                if let Some(w) = app.get_webview_window("prompter") {
                    let _ = w.show();
                }
            }
            "quit" => {
                voice::stop_all(app);
                remote::shutdown(app);
                app.exit(0);
            }
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                show_window(tray.app_handle(), "main");
            }
        });
    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }
    builder.build(app)?;
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        // Hand gestures read the webcam in the prompter. Only the app's own pages run in these
        // windows, and gestures are off until turned on in Settings, so the camera is allowed
        // without a browser-style prompt. Everything else keeps the default behaviour.
        .on_permission_request(|webview, kind| {
            use tauri::webview::{PermissionKind, PermissionResponse};
            match (kind, webview.label()) {
                (PermissionKind::Camera, "prompter" | "main") => PermissionResponse::Allow,
                _ => PermissionResponse::Default,
            }
        })
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            show_window(app, "main");
        }))
        .plugin(tauri_plugin_opener::init())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(hotkeys::handler)
                .build(),
        )
        .plugin(
            tauri_plugin_window_state::Builder::new()
                .with_state_flags(StateFlags::SIZE | StateFlags::POSITION | StateFlags::MAXIMIZED)
                .with_filename(WINDOW_STATE_FILE)
                .build(),
        )
        .manage(TaskbarHidden(AtomicBool::new(true)))
        .manage(hotkeys::HotkeyMap::default())
        .manage(voice::VoiceState::default())
        .manage(remote::RemoteState::default())
        .invoke_handler(tauri::generate_handler![
            store::load_data,
            store::save_data,
            images::image_save,
            assistant::assistant_models,
            assistant::assistant_chat,
            assistant::assistant_ollama_installed,
            assistant::assistant_start_ollama,
            assistant::assistant_open_download,
            images::image_read,
            capture::set_capture_hidden,
            capture::capture_state,
            hotkeys::set_hotkeys,
            voice::voice_devices,
            voice::voice_start,
            voice::voice_stop,
            quit_app,
            run_action,
            open_github,
            open_camera_settings,
            set_taskbar_hidden,
            wake_prompter,
            remote::remote_set_enabled,
            remote::remote_info,
            remote::remote_new_code,
            remote::remote_show_pairing,
        ])
        .setup(|app| {
            place_prompter_first_run(app.handle());
            if let Some(window) = app.get_webview_window("prompter") {
                overlay::watch_photos(window)?;
            }
            build_tray(app)?;
            remote::init(app.handle());
            Ok(())
        })
        .on_window_event(|window, event| {
            // Without a taskbar button a minimised window would park in a corner of the
            // desktop, so send it to the tray instead. The tray icon or Ctrl+Alt+O brings it back.
            if let WindowEvent::Resized(_) = event {
                if window.label() == "prompter" && window.is_minimized().unwrap_or(false) {
                    restore_prompter(window);
                }
                let hidden = window.app_handle().state::<TaskbarHidden>().0.load(Ordering::SeqCst);
                if hidden && window.label() == "main" && window.is_minimized().unwrap_or(false) {
                    let _ = window.hide();
                    // The prompter tells the person where the window went.
                    let _ = window.app_handle().emit_to("prompter", "gp:main-to-tray", ());
                }
            }
            if let WindowEvent::CloseRequested { api, .. } = event {
                match window.label() {
                    // Closing the prompter just hides it; it comes back from the controls or tray.
                    "prompter" => {
                        api.prevent_close();
                        let _ = window.hide();
                    }
                    // Closing the main window quits the app. The page decides, so it can
                    // ask first while a script is scrolling; it then calls `quit_app`.
                    "main" => {
                        api.prevent_close();
                        let _ = window.app_handle().emit_to("main", "gp:close-requested", ());
                    }
                    _ => {}
                }
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running Ghost In The Script");
}
