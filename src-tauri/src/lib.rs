mod config;
mod hook;
mod win_actions;

use config::{load_config, normalize_config, save_config as persist_config, WheelConfig};
use hook::HookController;
use std::fs::OpenOptions;
use std::io::Write;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::thread;
use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIcon, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Manager, State, WindowEvent, Wry,
};
use windows::core::PCWSTR;
use windows::Win32::Foundation::{ERROR_ALREADY_EXISTS, GetLastError, HWND, RECT, WAIT_OBJECT_0};
use windows::Win32::System::Threading::{
    CreateEventW, CreateMutexW, OpenEventW, SetEvent, WaitForSingleObject, EVENT_MODIFY_STATE,
    INFINITE,
};
use windows::Win32::UI::WindowsAndMessaging::{GetWindowRect, ShowWindow, SW_HIDE};

struct LocaleUiStrings {
    editor_title: &'static str,
    tray_open_editor: &'static str,
    tray_open_wheel: &'static str,
    tray_pause: &'static str,
    tray_resume: &'static str,
    tray_quit: &'static str,
    tray_tooltip: &'static str,
}

fn locale_strings(lang: &str) -> LocaleUiStrings {
    match lang {
        "en" => LocaleUiStrings {
            editor_title: "ValorantFlickWheel Settings",
            tray_open_editor: "Open Settings",
            tray_open_wheel: "Open Wheel",
            tray_pause: "Pause Detection",
            tray_resume: "Resume Detection",
            tray_quit: "Quit ValorantFlickWheel",
            tray_tooltip: "ValorantFlickWheel — Running in background",
        },
        _ => LocaleUiStrings {
            editor_title: "ValorantFlickWheel 設定",
            tray_open_editor: "開啟轉盤設定",
            tray_open_wheel: "呼叫轉盤",
            tray_pause: "暫停偵測",
            tray_resume: "恢復偵測",
            tray_quit: "結束 ValorantFlickWheel",
            tray_tooltip: "ValorantFlickWheel — 背景運行中",
        },
    }
}

struct TrayMenuState {
    open_item: MenuItem<Wry>,
    test_item: MenuItem<Wry>,
    pause_item: MenuItem<Wry>,
    quit_item: MenuItem<Wry>,
    tray: Mutex<Option<TrayIcon<Wry>>>,
}

struct AppState {
    config: Arc<Mutex<Option<WheelConfig>>>,
    hook: OnceLock<HookController>,
    tray_menu: OnceLock<TrayMenuState>,
    picking_file: AtomicBool,
}

impl AppState {
    fn new() -> Self {
        Self {
            config: Arc::new(Mutex::new(None)),
            hook: OnceLock::new(),
            tray_menu: OnceLock::new(),
            picking_file: AtomicBool::new(false),
        }
    }
}

fn apply_ui_language(app: &AppHandle, lang: &str) {
    let strings = locale_strings(lang);
    let app_main = app.clone();
    let _ = app.run_on_main_thread(move || {
        if let Some(win) = app_main.get_webview_window("editor") {
            let _ = win.set_title(strings.editor_title);
        }
        if let Some(state) = app_main.try_state::<AppState>() {
            let paused = state.hook.get().map(|h| h.is_paused()).unwrap_or(false);
            if let Some(tm) = state.tray_menu.get() {
                let _ = tm.open_item.set_text(strings.tray_open_editor);
                let _ = tm.test_item.set_text(strings.tray_open_wheel);
                let _ = tm.pause_item.set_text(if paused {
                    strings.tray_resume
                } else {
                    strings.tray_pause
                });
                let _ = tm.quit_item.set_text(strings.tray_quit);
                if let Ok(guard) = tm.tray.lock() {
                    if let Some(tray) = guard.as_ref() {
                        let _ = tray.set_tooltip(Some(strings.tray_tooltip));
                    }
                }
            }
        }
    });
}

struct PickerGuard<'a>(&'a AtomicBool);
impl Drop for PickerGuard<'_> {
    fn drop(&mut self) {
        self.0.store(false, Ordering::Release);
    }
}

fn ensure_config_loaded(app: &AppHandle, state: &AppState) -> WheelConfig {
    if let Ok(mut guard) = state.config.lock() {
        if let Some(cfg) = guard.as_ref() {
            return cfg.clone();
        }
        let loaded = load_config(app);
        *guard = Some(loaded.clone());
        return loaded;
    }
    WheelConfig::default()
}

fn append_app_log(app: Option<&AppHandle>, msg: &str) {
    eprintln!("{msg}");
    if let Some(handle) = app {
        if let Ok(dir) = handle.path().app_config_dir() {
            let _ = std::fs::create_dir_all(&dir);
            let path = dir.join("app.log");
            if let Ok(mut file) = OpenOptions::new().create(true).append(true).open(path) {
                let _ = writeln!(file, "{msg}");
            }
        }
    }
}

#[tauri::command]
fn debug_log(app: AppHandle, msg: String) {
    append_app_log(Some(&app), &format!("[WebView] {msg}"));
}

#[tauri::command]
fn get_config(app: AppHandle, state: State<'_, AppState>) -> WheelConfig {
    append_app_log(Some(&app), "[ValorantFlickWheel] get_config invoked");
    ensure_config_loaded(&app, &state)
}

#[tauri::command]
async fn save_config(
    app: AppHandle,
    state: State<'_, AppState>,
    config: WheelConfig,
) -> Result<WheelConfig, String> {
    let normalized = normalize_config(config);
    let startup_changed = state
        .config
        .lock()
        .ok()
        .and_then(|guard| {
            guard
                .as_ref()
                .map(|prev| {
                    prev.launch_on_startup != normalized.launch_on_startup
                        || prev.start_minimized != normalized.start_minimized
                })
        })
        .unwrap_or(true);

    if startup_changed {
        win_actions::sync_startup_registry(normalized.launch_on_startup, normalized.start_minimized)?;
    }

    if let Ok(mut guard) = state.config.lock() {
        *guard = Some(normalized.clone());
    }
    if let Some(hook) = state.hook.get() {
        hook.update_config(&normalized);
    }
    apply_ui_language(&app, &normalized.language);
    let _ = app.emit_to("overlay", "wheel:config-updated", &normalized);

    let app_for_io = app.clone();
    let cfg_for_io = normalized.clone();
    tauri::async_runtime::spawn_blocking(move || persist_config(&app_for_io, &cfg_for_io))
        .await
        .map_err(|e| format!("Save task error: {e}"))??;

    Ok(normalized)
}

#[tauri::command]
async fn reset_default_config(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<WheelConfig, String> {
    let cfg = WheelConfig::default();
    let _ = win_actions::sync_startup_registry(cfg.launch_on_startup, cfg.start_minimized);
    if let Ok(mut guard) = state.config.lock() {
        *guard = Some(cfg.clone());
    }
    if let Some(hook) = state.hook.get() {
        hook.update_config(&cfg);
    }
    apply_ui_language(&app, &cfg.language);
    let _ = app.emit_to("overlay", "wheel:config-updated", &cfg);

    let app_for_io = app.clone();
    let cfg_for_io = cfg.clone();
    tauri::async_runtime::spawn_blocking(move || persist_config(&app_for_io, &cfg_for_io))
        .await
        .map_err(|e| format!("Reset task error: {e}"))??;

    Ok(cfg)
}

#[tauri::command]
fn list_running_apps() -> Vec<win_actions::RunningAppInfo> {
    win_actions::list_running_window_apps()
}

#[tauri::command]
fn set_hotkey_recording(state: State<'_, AppState>, recording: bool) {
    if let Some(hook) = state.hook.get() {
        hook.set_recording_hotkey(recording);
    }
}

#[tauri::command]
async fn extract_file_icon(path: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        thread::spawn(move || win_actions::extract_file_icon_data_url(&path))
            .join()
            .map_err(|_| "Icon extraction thread panicked".to_string())?
    })
    .await
    .map_err(|e| format!("Task join error: {e}"))?
}

#[tauri::command]
async fn pick_target_file(state: State<'_, AppState>) -> Result<Option<String>, String> {
    if state
        .picking_file
        .compare_exchange(false, true, Ordering::AcqRel, Ordering::Acquire)
        .is_err()
    {
        return Ok(None);
    }
    let _guard = PickerGuard(&state.picking_file);

    let result = tauri::async_runtime::spawn_blocking(|| {
        thread::spawn(|| {
            rfd::FileDialog::new()
                .set_title("選擇應用程式、捷徑或檔案")
                .pick_file()
                .map(|p| p.to_string_lossy().into_owned())
        })
        .join()
        .ok()
        .flatten()
    })
    .await
    .map_err(|e| format!("File dialog error: {e}"))?;

    Ok(result)
}

#[tauri::command]
async fn pick_target_folder(state: State<'_, AppState>) -> Result<Option<String>, String> {
    if state
        .picking_file
        .compare_exchange(false, true, Ordering::AcqRel, Ordering::Acquire)
        .is_err()
    {
        return Ok(None);
    }
    let _guard = PickerGuard(&state.picking_file);

    let result = tauri::async_runtime::spawn_blocking(|| {
        thread::spawn(|| {
            rfd::FileDialog::new()
                .set_title("選擇資料夾")
                .pick_folder()
                .map(|p| p.to_string_lossy().into_owned())
        })
        .join()
        .ok()
        .flatten()
    })
    .await
    .map_err(|e| format!("Folder dialog error: {e}"))?;

    Ok(result)
}

#[tauri::command]
async fn trigger_test_wheel(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    let (mut target_x, mut target_y) = win_actions::get_cursor_screen_pos();
    if let Some(editor) = app.get_webview_window("editor") {
        if let Ok(hwnd_val) = editor.hwnd() {
            let mut rc = RECT::default();
            unsafe {
                if GetWindowRect(HWND(hwnd_val.0), &mut rc).is_ok() {
                    target_x = (rc.left + rc.right) / 2;
                    target_y = (rc.top + rc.bottom) / 2;
                }
            }
        }
    }
    if let Some(hook) = state.hook.get() {
        hook.open_at(target_x, target_y, 0);
    }
    Ok(())
}

#[tauri::command]
fn get_overlay_state(state: State<'_, AppState>) -> hook::OverlayStatePayload {
    if let Some(hook) = state.hook.get() {
        hook.current_payload()
    } else {
        hook::OverlayStatePayload {
            open: false,
            selected_index: None,
            cursor_angle_deg: None,
            selection_source: hook::SelectionSource::None,
            center_x: 0,
            center_y: 0,
        }
    }
}

#[tauri::command]
fn close_wheel(state: State<'_, AppState>) {
    if let Some(hook) = state.hook.get() {
        hook.close();
    }
}

fn hide_editor_window(app: &AppHandle) {
    let app_main = app.clone();
    let _ = app.run_on_main_thread(move || {
        if let Some(win) = app_main.get_webview_window("editor") {
            let _ = win.hide();
            if let Ok(hwnd_val) = win.hwnd() {
                unsafe {
                    let _ = ShowWindow(HWND(hwnd_val.0), SW_HIDE);
                }
            }
        }
    });
}

#[tauri::command]
fn hide_editor_to_tray(app: AppHandle) {
    hide_editor_window(&app);
}

#[tauri::command]
fn quit_app(app: AppHandle) {
    app.exit(0);
}

fn show_editor_window(app: &AppHandle) {
    let app_main = app.clone();
    let _ = app.run_on_main_thread(move || {
        if let Some(win) = app_main.get_webview_window("editor") {
            let _ = win.unminimize();
            let _ = win.show();
            let _ = win.set_focus();
        }
    });
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let mutex_name: Vec<u16> = "Local\\ValorantFlickWheelSingleInstanceMutex\0"
        .encode_utf16()
        .collect();
    let show_event_name: Vec<u16> = "Local\\ValorantFlickWheelShowEditorEvent\0"
        .encode_utf16()
        .collect();

    let _instance_mutex = unsafe {
        let handle = CreateMutexW(None, false, PCWSTR(mutex_name.as_ptr()));
        if GetLastError() == ERROR_ALREADY_EXISTS {
            if let Ok(ev) = OpenEventW(EVENT_MODIFY_STATE, false, PCWSTR(show_event_name.as_ptr())) {
                let _ = SetEvent(ev);
            }
            return;
        }
        handle
    };

    tauri::Builder::default()
        .manage(AppState::new())
        .setup(move |app| {
            let handle = app.handle().clone();
            if let Ok(dir) = handle.path().app_config_dir() {
                let _ = std::fs::create_dir_all(&dir);
                let _ = std::fs::write(dir.join("app.log"), "");
            }
            append_app_log(Some(&handle), "[ValorantFlickWheel] setup starting");

            let wake_handle = handle.clone();
            thread::spawn(move || unsafe {
                if let Ok(ev) = CreateEventW(None, false, false, PCWSTR(show_event_name.as_ptr())) {
                    while WaitForSingleObject(ev, INFINITE) == WAIT_OBJECT_0 {
                        show_editor_window(&wake_handle);
                    }
                }
            });

            let state = handle.state::<AppState>();
            let initial_cfg = ensure_config_loaded(&handle, &state);
            let initial_lang = initial_cfg.language.clone();
            let init_strings = locale_strings(&initial_lang);
            let hook = HookController::start(handle.clone(), initial_cfg, state.config.clone());
            let _ = state.hook.set(hook);

            let open_item =
                MenuItem::with_id(app, "open_editor", init_strings.tray_open_editor, true, None::<&str>)?;
            let test_item =
                MenuItem::with_id(app, "open_wheel", init_strings.tray_open_wheel, true, None::<&str>)?;
            let pause_item =
                MenuItem::with_id(app, "toggle_pause", init_strings.tray_pause, true, None::<&str>)?;
            let quit_item =
                MenuItem::with_id(app, "quit", init_strings.tray_quit, true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&open_item, &test_item, &pause_item, &quit_item])?;

            let pause_item_clone = pause_item.clone();
            let mut tray_builder = TrayIconBuilder::new()
                .menu(&menu)
                .tooltip(init_strings.tray_tooltip)
                .show_menu_on_left_click(false)
                .on_menu_event(move |app, event| match event.id.as_ref() {
                    "open_editor" => show_editor_window(app),
                    "open_wheel" => {
                        let (x, y) = win_actions::get_cursor_screen_pos();
                        if let Some(state) = app.try_state::<AppState>() {
                            if let Some(hook) = state.hook.get() {
                                hook.open_at(x, y, 0);
                            }
                        }
                    }
                    "toggle_pause" => {
                        if let Some(state) = app.try_state::<AppState>() {
                            if let Some(hook) = state.hook.get() {
                                let next_paused = !hook.is_paused();
                                hook.set_paused(next_paused);
                                let cur_lang = state
                                    .config
                                    .lock()
                                    .ok()
                                    .and_then(|g| g.as_ref().map(|c| c.language.clone()))
                                    .unwrap_or_else(|| "zh-TW".to_string());
                                let loc = locale_strings(&cur_lang);
                                let label = if next_paused {
                                    loc.tray_resume
                                } else {
                                    loc.tray_pause
                                };
                                let _ = pause_item_clone.set_text(label);
                            }
                        }
                    }
                    "quit" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        show_editor_window(tray.app_handle());
                    }
                });

            if let Some(icon) = app.default_window_icon().cloned() {
                tray_builder = tray_builder.icon(icon);
            }
            let tray = tray_builder.build(app)?;
            let _ = state.tray_menu.set(TrayMenuState {
                open_item,
                test_item,
                pause_item,
                quit_item,
                tray: Mutex::new(Some(tray)),
            });
            apply_ui_language(&handle, &initial_lang);

            let start_minimized_arg = std::env::args().any(|a| a == "--minimized");
            if !start_minimized_arg {
                show_editor_window(&handle);
            }

            append_app_log(Some(&handle), "[ValorantFlickWheel] setup complete");

            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label() == "editor" {
                if let WindowEvent::CloseRequested { api, .. } = event {
                    api.prevent_close();
                    show_editor_window(window.app_handle());
                    let _ = window.app_handle().emit_to("editor", "editor:close-requested", ());
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            debug_log,
            get_config,
            save_config,
            reset_default_config,
            extract_file_icon,
            pick_target_file,
            pick_target_folder,
            list_running_apps,
            set_hotkey_recording,
            trigger_test_wheel,
            get_overlay_state,
            close_wheel,
            hide_editor_to_tray,
            quit_app,
        ])
        .run(tauri::generate_context!())
        .expect("error while running ValorantFlickWheel");
}
