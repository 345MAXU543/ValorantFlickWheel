use crate::config::WheelConfig;
use crate::win_actions::{self, HotkeySpec, RADIAL_INJECTED_EXTRA_INFO};
use serde::Serialize;
use std::collections::HashSet;
use std::ffi::c_void;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{mpsc, Arc, Condvar, Mutex, OnceLock};
use std::thread;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager};
use windows::Win32::Foundation::{HWND, LPARAM, LRESULT, POINT, RECT, WPARAM};
use windows::Win32::Graphics::Gdi::{
    GetMonitorInfoW, MonitorFromPoint, MONITORINFO, MONITOR_DEFAULTTONEAREST,
};
use windows::Win32::System::LibraryLoader::GetModuleHandleW;
use windows::Win32::UI::HiDpi::{GetDpiForMonitor, MDT_EFFECTIVE_DPI};
use windows::Win32::UI::Input::KeyboardAndMouse::{
    GetAsyncKeyState, VIRTUAL_KEY, VK_CONTROL, VK_ESCAPE, VK_LCONTROL, VK_LMENU, VK_LSHIFT,
    VK_LWIN, VK_MENU, VK_RCONTROL, VK_RMENU, VK_RSHIFT, VK_RWIN, VK_SHIFT,
};
use windows::Win32::UI::WindowsAndMessaging::{
    CallNextHookEx, DispatchMessageW, GetForegroundWindow, GetMessageW, GetWindowLongW,
    SetWindowLongW, SetWindowPos, SetWindowsHookExW, ShowWindow, TranslateMessage,
    UnhookWindowsHookEx, GWL_EXSTYLE, HHOOK, HWND_TOPMOST, KBDLLHOOKSTRUCT, LLKHF_INJECTED, MSG,
    MSLLHOOKSTRUCT, SWP_HIDEWINDOW, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE, SWP_NOZORDER,
    SWP_SHOWWINDOW, SW_HIDE, WH_KEYBOARD_LL, WH_MOUSE_LL, WM_KEYDOWN, WM_KEYUP, WM_LBUTTONDOWN,
    WM_LBUTTONUP, WM_MBUTTONDOWN, WM_MBUTTONUP, WM_MOUSEMOVE, WM_MOUSEWHEEL, WM_RBUTTONDOWN,
    WM_RBUTTONUP, WM_SYSKEYDOWN, WM_SYSKEYUP, WM_XBUTTONDOWN, WM_XBUTTONUP, WS_EX_NOACTIVATE,
    WS_EX_TOOLWINDOW, WS_EX_TOPMOST,
};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum SelectionSource {
    None,
    Cursor,
    Scroll,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OverlayStatePayload {
    pub open: bool,
    pub selected_index: Option<usize>,
    pub cursor_angle_deg: Option<f64>,
    pub selection_source: SelectionSource,
    pub center_x: i32,
    pub center_y: i32,
}

enum HookMsg {
    Open {
        win_x: i32,
        win_y: i32,
        win_phys: i32,
        payload: OverlayStatePayload,
    },
    Update(OverlayStatePayload),
    Close,
    Confirm {
        slot_index: usize,
        prev_hwnd: isize,
    },
    ReplayShortMiddle,
    ReplayShortKey(u32),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum HoldSource {
    MiddleMouse,
    Key(u32),
}

#[derive(Debug, Clone, Copy)]
struct PendingHold {
    seq: u64,
    source: HoldSource,
    prev_hwnd: isize,
}

struct HookState {
    open: bool,
    opened_at: Instant,
    slots_count: usize,
    wheel_size_logical: f64,
    deadzone_logical: f64,
    double_click_ms: u64,
    hold_ms: u64,
    triggers_middle_double: bool,
    triggers_middle_hold: bool,
    triggers_xbutton1: bool,
    triggers_xbutton2: bool,
    trigger_hotkeys: Vec<HotkeySpec>,
    trigger_hold_vks: Vec<u32>,
    excluded_apps: HashSet<String>,
    exclude_fullscreen: bool,
    center_x: i32,
    center_y: i32,
    dpi_scale: f64,
    selected_index: Option<usize>,
    cursor_angle_deg: Option<f64>,
    selection_source: SelectionSource,
    last_scroll_cursor: Option<(i32, i32)>,
    scroll_accum: i32,
    last_middle_down: Option<(Instant, i32, i32)>,
    last_angle_emit: Instant,
    last_emitted_angle_deg: Option<f64>,
    swallow_next_mbutton_up: bool,
    swallow_next_lbutton_up: bool,
    swallow_next_rbutton_up: bool,
    swallow_next_xbutton_up: Option<u16>,
    swallow_next_keyup_vk: Option<u32>,
    next_hold_seq: u64,
    pending_hold: Option<PendingHold>,
    active_hold_source: Option<HoldSource>,
    prev_foreground_hwnd: isize,
}

impl HookState {
    fn from_config(cfg: &WheelConfig) -> Self {
        let mut st = Self {
            open: false,
            opened_at: Instant::now(),
            slots_count: cfg.slots_count.max(4),
            wheel_size_logical: cfg.wheel_size,
            deadzone_logical: cfg.deadzone_px,
            double_click_ms: cfg.double_click_ms,
            hold_ms: cfg.hold_ms,
            triggers_middle_double: false,
            triggers_middle_hold: false,
            triggers_xbutton1: false,
            triggers_xbutton2: false,
            trigger_hotkeys: Vec::new(),
            trigger_hold_vks: Vec::new(),
            excluded_apps: HashSet::new(),
            exclude_fullscreen: false,
            center_x: 0,
            center_y: 0,
            dpi_scale: 1.0,
            selected_index: None,
            cursor_angle_deg: None,
            selection_source: SelectionSource::None,
            last_scroll_cursor: None,
            scroll_accum: 0,
            last_middle_down: None,
            last_angle_emit: Instant::now(),
            last_emitted_angle_deg: None,
            swallow_next_mbutton_up: false,
            swallow_next_lbutton_up: false,
            swallow_next_rbutton_up: false,
            swallow_next_xbutton_up: None,
            swallow_next_keyup_vk: None,
            next_hold_seq: 0,
            pending_hold: None,
            active_hold_source: None,
            prev_foreground_hwnd: 0,
        };
        st.apply_config(cfg);
        st
    }

    fn apply_config(&mut self, cfg: &WheelConfig) {
        self.slots_count = cfg.slots_count.max(4);
        self.wheel_size_logical = cfg.wheel_size;
        self.deadzone_logical = cfg.deadzone_px;
        self.double_click_ms = cfg.double_click_ms;
        self.hold_ms = cfg.hold_ms.clamp(120, 600);
        self.triggers_middle_hold = cfg.triggers.iter().any(|t| t.kind == "middle_hold");
        self.triggers_middle_double =
            !self.triggers_middle_hold && cfg.triggers.iter().any(|t| t.kind == "middle_double");
        self.triggers_xbutton1 = cfg.triggers.iter().any(|t| t.kind == "xbutton1");
        self.triggers_xbutton2 = cfg.triggers.iter().any(|t| t.kind == "xbutton2");
        self.trigger_hotkeys = cfg
            .triggers
            .iter()
            .filter(|t| t.kind == "hotkey")
            .filter_map(|t| win_actions::parse_hotkey_spec(&t.hotkey))
            .collect();
        self.trigger_hold_vks = cfg
            .triggers
            .iter()
            .filter(|t| t.kind == "key_hold")
            .filter_map(|t| win_actions::parse_virtual_key(&t.hotkey))
            .map(|vk| vk.0 as u32)
            .collect();
        self.excluded_apps = cfg.excluded_apps.iter().cloned().collect();
        self.exclude_fullscreen = cfg.exclude_fullscreen;
        if let Some(idx) = self.selected_index {
            if idx >= self.slots_count {
                self.selected_index = Some(idx % self.slots_count);
            }
        }
    }

    fn payload(&self) -> OverlayStatePayload {
        OverlayStatePayload {
            open: self.open,
            selected_index: self.selected_index,
            cursor_angle_deg: self.cursor_angle_deg,
            selection_source: self.selection_source,
            center_x: self.center_x,
            center_y: self.center_y,
        }
    }

    fn resolve_release_selection(&mut self, pt_x: i32, pt_y: i32) {
        if self.selection_source != SelectionSource::Scroll {
            let dx = (pt_x - self.center_x) as f64;
            let dy = (pt_y - self.center_y) as f64;
            self.selected_index = cursor_slot_in_bounds(
                dx,
                dy,
                self.wheel_size_logical,
                self.deadzone_logical,
                self.dpi_scale,
                self.slots_count,
            )
            .map(|v| v.0);
        }
    }

    fn take_confirm_or_close(&mut self) -> HookMsg {
        let selected = self.selected_index;
        let prev_hwnd = self.prev_foreground_hwnd;
        self.open = false;
        self.active_hold_source = None;
        self.selected_index = None;
        self.cursor_angle_deg = None;
        self.selection_source = SelectionSource::None;
        if let Some(idx) = selected {
            HookMsg::Confirm {
                slot_index: idx,
                prev_hwnd,
            }
        } else {
            HookMsg::Close
        }
    }
}

struct HookShared {
    tx: mpsc::Sender<HookMsg>,
    is_open: AtomicBool,
    is_paused: AtomicBool,
    is_recording: AtomicBool,
    listen_mbutton: AtomicBool,
    listen_mbutton_hold: AtomicBool,
    listen_xbutton1: AtomicBool,
    listen_xbutton2: AtomicBool,
    has_hotkey_trigger: AtomicBool,
    has_key_hold_trigger: AtomicBool,
    has_pending_hold: AtomicBool,
    has_pending_up_swallow: AtomicBool,
    has_pending_keyup_swallow: AtomicBool,
    hold_signal: (Mutex<Option<(u64, Instant)>>, Condvar),
    state: Mutex<HookState>,
}

impl HookShared {
    fn sync_trigger_atomics(&self, st: &HookState) {
        self.listen_mbutton
            .store(st.triggers_middle_double, Ordering::Release);
        self.listen_mbutton_hold
            .store(st.triggers_middle_hold, Ordering::Release);
        self.listen_xbutton1
            .store(st.triggers_xbutton1, Ordering::Release);
        self.listen_xbutton2
            .store(st.triggers_xbutton2, Ordering::Release);
        self.has_hotkey_trigger
            .store(!st.trigger_hotkeys.is_empty(), Ordering::Release);
        self.has_key_hold_trigger
            .store(!st.trigger_hold_vks.is_empty(), Ordering::Release);
    }

    fn sync_swallow_atomic(&self, st: &HookState) {
        self.has_pending_up_swallow.store(
            st.swallow_next_mbutton_up
                || st.swallow_next_lbutton_up
                || st.swallow_next_rbutton_up
                || st.swallow_next_xbutton_up.is_some(),
            Ordering::Release,
        );
        self.has_pending_keyup_swallow
            .store(st.swallow_next_keyup_vk.is_some(), Ordering::Release);
    }

    fn schedule_hold_deadline(&self, seq: u64, hold_ms: u64) {
        let (mtx, cvar) = &self.hold_signal;
        if let Ok(mut guard) = mtx.lock() {
            *guard = Some((seq, Instant::now() + Duration::from_millis(hold_ms)));
            cvar.notify_one();
        }
    }

    fn cancel_hold_deadline(&self) {
        let (mtx, cvar) = &self.hold_signal;
        if let Ok(mut guard) = mtx.lock() {
            *guard = None;
            cvar.notify_one();
        }
    }
}

static HOOK_SHARED: OnceLock<Arc<HookShared>> = OnceLock::new();

pub struct HookController {
    shared: Arc<HookShared>,
}

impl HookController {
    pub fn start(
        app: AppHandle,
        initial_cfg: WheelConfig,
        config_state: Arc<Mutex<Option<WheelConfig>>>,
    ) -> Self {
        let (tx, rx) = mpsc::channel::<HookMsg>();
        let initial_state = HookState::from_config(&initial_cfg);
        let shared = Arc::new(HookShared {
            tx,
            is_open: AtomicBool::new(false),
            is_paused: AtomicBool::new(false),
            is_recording: AtomicBool::new(false),
            listen_mbutton: AtomicBool::new(initial_state.triggers_middle_double),
            listen_mbutton_hold: AtomicBool::new(initial_state.triggers_middle_hold),
            listen_xbutton1: AtomicBool::new(initial_state.triggers_xbutton1),
            listen_xbutton2: AtomicBool::new(initial_state.triggers_xbutton2),
            has_hotkey_trigger: AtomicBool::new(!initial_state.trigger_hotkeys.is_empty()),
            has_key_hold_trigger: AtomicBool::new(!initial_state.trigger_hold_vks.is_empty()),
            has_pending_hold: AtomicBool::new(false),
            has_pending_up_swallow: AtomicBool::new(false),
            has_pending_keyup_swallow: AtomicBool::new(false),
            hold_signal: (Mutex::new(None), Condvar::new()),
            state: Mutex::new(initial_state),
        });

        let _ = HOOK_SHARED.set(shared.clone());

        // Setup overlay HWND style on main thread
        let app_for_style = app.clone();
        let _ = app.run_on_main_thread(move || {
            if let Some(win) = app_for_style.get_webview_window("overlay") {
                if let Ok(hwnd_val) = win.hwnd() {
                    unsafe {
                        let hwnd = HWND(hwnd_val.0);
                        let ex = GetWindowLongW(hwnd, GWL_EXSTYLE);
                        SetWindowLongW(
                            hwnd,
                            GWL_EXSTYLE,
                            ex | (WS_EX_NOACTIVATE.0 as i32)
                                | (WS_EX_TOOLWINDOW.0 as i32)
                                | (WS_EX_TOPMOST.0 as i32),
                        );
                    }
                }
            }
        });

        // Hold-threshold deadline watcher thread (for long-press triggers)
        let hold_shared = shared.clone();
        thread::spawn(move || {
            let (mtx, cvar) = &hold_shared.hold_signal;
            loop {
                let target = {
                    let mut guard = match mtx.lock() {
                        Ok(g) => g,
                        Err(_) => break,
                    };
                    loop {
                        match *guard {
                            None => {
                                guard = match cvar.wait(guard) {
                                    Ok(g) => g,
                                    Err(_) => return,
                                };
                            }
                            Some((seq, deadline)) => {
                                let now = Instant::now();
                                if now >= deadline {
                                    *guard = None;
                                    break Some(seq);
                                }
                                let (g, _) = match cvar.wait_timeout(guard, deadline - now) {
                                    Ok(res) => res,
                                    Err(_) => return,
                                };
                                guard = g;
                            }
                        }
                    }
                };

                if let Some(seq) = target {
                    if let Ok(mut st) = hold_shared.state.lock() {
                        let matches = st.pending_hold.map(|h| h.seq) == Some(seq);
                        if matches
                            && !st.open
                            && !hold_shared.is_paused.load(Ordering::Relaxed)
                            && !hold_shared.is_recording.load(Ordering::Relaxed)
                        {
                            if let Some(hold) = st.pending_hold.take() {
                                hold_shared.has_pending_hold.store(false, Ordering::Release);
                                match hold.source {
                                    HoldSource::MiddleMouse => st.swallow_next_mbutton_up = true,
                                    HoldSource::Key(vk) => st.swallow_next_keyup_vk = Some(vk),
                                }
                                hold_shared.sync_swallow_atomic(&st);
                                let (cx, cy) = win_actions::get_cursor_screen_pos();
                                perform_open(
                                    &mut st,
                                    &hold_shared,
                                    cx,
                                    cy,
                                    hold.prev_hwnd,
                                    Some(hold.source),
                                );
                            }
                        }
                    }
                }
            }
        });

        // Worker thread to handle Tauri UI events, window visibility & action execution
        let app_worker = app.clone();
        thread::spawn(move || {
            let mut deferred_msg: Option<HookMsg> = None;
            loop {
                let msg = match deferred_msg.take() {
                    Some(m) => m,
                    None => match rx.recv() {
                        Ok(m) => m,
                        Err(_) => break,
                    },
                };
                match msg {
                    HookMsg::Open {
                        win_x,
                        win_y,
                        win_phys,
                        payload,
                    } => {
                        let _ = app_worker.emit_to("overlay", "wheel:state", &payload);
                        let app_main = app_worker.clone();
                        let _ = app_worker.run_on_main_thread(move || {
                            if let Some(win) = app_main.get_webview_window("overlay") {
                                if let Ok(hwnd_val) = win.hwnd() {
                                    unsafe {
                                        let hwnd = HWND(hwnd_val.0);
                                        let _ = SetWindowPos(
                                            hwnd,
                                            Some(HWND_TOPMOST),
                                            win_x,
                                            win_y,
                                            win_phys,
                                            win_phys,
                                            SWP_NOACTIVATE | SWP_SHOWWINDOW,
                                        );
                                    }
                                }
                            }
                        });
                    }
                    HookMsg::Update(mut payload) => {
                        while let Ok(next) = rx.try_recv() {
                            match next {
                                HookMsg::Update(newer) => payload = newer,
                                other => {
                                    deferred_msg = Some(other);
                                    break;
                                }
                            }
                        }
                        let _ = app_worker.emit_to("overlay", "wheel:state", &payload);
                    }
                    HookMsg::Close => {
                        let closed = OverlayStatePayload {
                            open: false,
                            selected_index: None,
                            cursor_angle_deg: None,
                            selection_source: SelectionSource::None,
                            center_x: 0,
                            center_y: 0,
                        };
                        let _ = app_worker.emit_to("overlay", "wheel:state", &closed);
                        hide_overlay_window(&app_worker);
                    }
                    HookMsg::Confirm {
                        slot_index,
                        prev_hwnd,
                    } => {
                        let action_opt = config_state.lock().ok().and_then(|guard| {
                            guard
                                .as_ref()
                                .and_then(|cfg| cfg.slots.get(slot_index).map(|s| s.action.clone()))
                        });
                        let has_executable = action_opt
                            .as_ref()
                            .map(|a| a.action_type != "none")
                            .unwrap_or(false);

                        if has_executable {
                            let closed = OverlayStatePayload {
                                open: false,
                                selected_index: Some(slot_index),
                                cursor_angle_deg: None,
                                selection_source: SelectionSource::None,
                                center_x: 0,
                                center_y: 0,
                            };
                            let _ = app_worker.emit_to("overlay", "wheel:confirm", slot_index);
                            let _ = app_worker.emit_to("overlay", "wheel:state", &closed);
                            hide_overlay_window(&app_worker);

                            if let Some(action) = action_opt {
                                thread::spawn(move || {
                                    win_actions::execute_action(&action, prev_hwnd);
                                });
                            }
                        } else {
                            let closed = OverlayStatePayload {
                                open: false,
                                selected_index: None,
                                cursor_angle_deg: None,
                                selection_source: SelectionSource::None,
                                center_x: 0,
                                center_y: 0,
                            };
                            let _ = app_worker.emit_to("overlay", "wheel:state", &closed);
                            hide_overlay_window(&app_worker);
                        }
                    }
                    HookMsg::ReplayShortMiddle => {
                        win_actions::replay_short_middle_click();
                    }
                    HookMsg::ReplayShortKey(vk) => {
                        win_actions::replay_short_key_tap(vk);
                    }
                }
            }
        });

        // Dedicated Win32 message-pump thread for WH_MOUSE_LL and WH_KEYBOARD_LL
        thread::spawn(move || unsafe {
            let hmod = GetModuleHandleW(None).unwrap_or_default();
            let mouse_hook: HHOOK =
                SetWindowsHookExW(WH_MOUSE_LL, Some(mouse_hook_proc), Some(hmod.into()), 0)
                    .unwrap_or_default();
            let kb_hook: HHOOK = SetWindowsHookExW(
                WH_KEYBOARD_LL,
                Some(keyboard_hook_proc),
                Some(hmod.into()),
                0,
            )
            .unwrap_or_default();

            let mut msg = MSG::default();
            while GetMessageW(&mut msg, None, 0, 0).into() {
                let _ = TranslateMessage(&msg);
                DispatchMessageW(&msg);
            }

            if !mouse_hook.is_invalid() {
                let _ = UnhookWindowsHookEx(mouse_hook);
            }
            if !kb_hook.is_invalid() {
                let _ = UnhookWindowsHookEx(kb_hook);
            }
        });

        Self { shared }
    }

    pub fn update_config(&self, cfg: &WheelConfig) {
        if let Ok(mut st) = self.shared.state.lock() {
            st.pending_hold = None;
            self.shared.has_pending_hold.store(false, Ordering::Release);
            self.shared.cancel_hold_deadline();
            st.apply_config(cfg);
            self.shared.sync_trigger_atomics(&st);
        }
    }

    pub fn set_paused(&self, paused: bool) {
        self.shared.is_paused.store(paused, Ordering::Release);
        if paused {
            if let Ok(mut st) = self.shared.state.lock() {
                st.pending_hold = None;
                self.shared.has_pending_hold.store(false, Ordering::Release);
                self.shared.cancel_hold_deadline();
            }
            self.close();
        }
    }

    pub fn is_paused(&self) -> bool {
        self.shared.is_paused.load(Ordering::Relaxed)
    }

    pub fn set_recording_hotkey(&self, recording: bool) {
        self.shared.is_recording.store(recording, Ordering::Release);
    }

    pub fn open_at(&self, target_x: i32, target_y: i32, prev_hwnd: isize) {
        let mut st = match self.shared.state.lock() {
            Ok(g) => g,
            Err(_) => return,
        };
        perform_open(&mut st, &self.shared, target_x, target_y, prev_hwnd, None);
    }

    pub fn current_payload(&self) -> OverlayStatePayload {
        self.shared
            .state
            .lock()
            .map(|st| st.payload())
            .unwrap_or(OverlayStatePayload {
                open: false,
                selected_index: None,
                cursor_angle_deg: None,
                selection_source: SelectionSource::None,
                center_x: 0,
                center_y: 0,
            })
    }

    pub fn close(&self) {
        if let Ok(mut st) = self.shared.state.lock() {
            if st.open {
                close_wheel_state(&mut st, &self.shared);
            }
        }
    }
}

fn perform_open(
    st: &mut HookState,
    shared: &HookShared,
    target_x: i32,
    target_y: i32,
    prev_hwnd: isize,
    hold_source: Option<HoldSource>,
) {
    let (win_x, win_y, win_phys, center_x, center_y, dpi_scale) =
        compute_overlay_placement(target_x, target_y, st.wheel_size_logical);

    st.open = true;
    shared.is_open.store(true, Ordering::Release);
    st.opened_at = Instant::now();
    st.last_middle_down = None;
    st.active_hold_source = hold_source;
    st.center_x = center_x;
    st.center_y = center_y;
    st.dpi_scale = dpi_scale;
    st.selected_index = None;
    st.cursor_angle_deg = None;
    st.selection_source = SelectionSource::None;
    st.last_scroll_cursor = None;
    st.scroll_accum = 0;
    st.last_emitted_angle_deg = None;
    st.prev_foreground_hwnd = prev_hwnd;

    let payload = st.payload();
    let _ = shared.tx.send(HookMsg::Open {
        win_x,
        win_y,
        win_phys,
        payload,
    });
}

fn close_wheel_state(st: &mut HookState, shared: &HookShared) {
    st.open = false;
    shared.is_open.store(false, Ordering::Release);
    st.active_hold_source = None;
    st.selected_index = None;
    st.cursor_angle_deg = None;
    st.selection_source = SelectionSource::None;
    let _ = shared.tx.send(HookMsg::Close);
}

fn confirm_or_close_wheel(st: &mut HookState, shared: &HookShared) {
    let msg = st.take_confirm_or_close();
    shared.is_open.store(false, Ordering::Release);
    let _ = shared.tx.send(msg);
}

fn hide_overlay_window(app: &AppHandle) {
    let app_main = app.clone();
    let _ = app.run_on_main_thread(move || {
        if let Some(win) = app_main.get_webview_window("overlay") {
            if let Ok(hwnd_val) = win.hwnd() {
                unsafe {
                    let hwnd = HWND(hwnd_val.0);
                    let _ = SetWindowPos(
                        hwnd,
                        None,
                        0,
                        0,
                        0,
                        0,
                        SWP_HIDEWINDOW | SWP_NOACTIVATE | SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER,
                    );
                    let _ = ShowWindow(hwnd, SW_HIDE);
                }
            }
        }
    });
}

fn compute_overlay_placement(
    cursor_x: i32,
    cursor_y: i32,
    wheel_size_logical: f64,
) -> (i32, i32, i32, i32, i32, f64) {
    let window_logical = wheel_size_logical + 140.0;
    let mut rc = RECT {
        left: 0,
        top: 0,
        right: 1920,
        bottom: 1080,
    };
    let mut dpi_scale = 1.0_f64;

    unsafe {
        let hmon = MonitorFromPoint(
            POINT {
                x: cursor_x,
                y: cursor_y,
            },
            MONITOR_DEFAULTTONEAREST,
        );
        let mut mi = MONITORINFO {
            cbSize: std::mem::size_of::<MONITORINFO>() as u32,
            ..Default::default()
        };
        if GetMonitorInfoW(hmon, &mut mi).as_bool() {
            rc = mi.rcMonitor;
        }
        let mut dpi_x = 96u32;
        let mut dpi_y = 96u32;
        if GetDpiForMonitor(hmon, MDT_EFFECTIVE_DPI, &mut dpi_x, &mut dpi_y).is_ok() && dpi_x > 0 {
            dpi_scale = (dpi_x as f64 / 96.0).max(1.0);
        }
    }

    let win_phys = (window_logical * dpi_scale).round() as i32;
    let max_x = (rc.right - win_phys).max(rc.left);
    let max_y = (rc.bottom - win_phys).max(rc.top);

    let win_x = (cursor_x - win_phys / 2).clamp(rc.left, max_x);
    let win_y = (cursor_y - win_phys / 2).clamp(rc.top, max_y);
    let center_x = win_x + win_phys / 2;
    let center_y = win_y + win_phys / 2;

    (win_x, win_y, win_phys, center_x, center_y, dpi_scale)
}

fn angle_to_slot(dx: f64, dy: f64, slots_count: usize) -> (usize, f64) {
    let angle_deg = dx.atan2(-dy).to_degrees().rem_euclid(360.0);
    let slice_deg = 360.0 / (slots_count as f64);
    let idx = (((angle_deg + slice_deg / 2.0).rem_euclid(360.0)) / slice_deg).floor() as usize
        % slots_count;
    (idx, angle_deg)
}

fn wheel_outer_radius_logical(wheel_size_logical: f64) -> f64 {
    // Matches FlickWheelSvg (viewBox width 530, outer sector radius ~232 at default 460+70)
    232.0 * ((wheel_size_logical + 70.0) / 530.0)
}

fn cursor_slot_in_bounds(
    dx: f64,
    dy: f64,
    wheel_size_logical: f64,
    deadzone_logical: f64,
    dpi_scale: f64,
    slots_count: usize,
) -> Option<(usize, f64)> {
    let dist = dx.hypot(dy);
    let deadzone = deadzone_logical * dpi_scale;
    let outer_radius = wheel_outer_radius_logical(wheel_size_logical) * dpi_scale;
    if dist < deadzone || dist > outer_radius {
        None
    } else {
        Some(angle_to_slot(dx, dy, slots_count))
    }
}

fn is_foreground_excluded(st: &HookState, fg_hwnd: HWND) -> bool {
    if st.exclude_fullscreen && win_actions::is_foreground_fullscreen(fg_hwnd) {
        return true;
    }
    if !st.excluded_apps.is_empty() {
        if let Some(proc_name) = win_actions::process_name_for_hwnd(fg_hwnd) {
            if st.excluded_apps.contains(&proc_name) {
                return true;
            }
        }
    }
    false
}

unsafe fn is_key_down(vk: VIRTUAL_KEY) -> bool {
    (GetAsyncKeyState(vk.0 as i32) as u16 & 0x8000) != 0
}

unsafe fn current_modifiers_match(spec: HotkeySpec) -> bool {
    let ctrl = is_key_down(VK_CONTROL) || is_key_down(VK_LCONTROL) || is_key_down(VK_RCONTROL);
    let shift = is_key_down(VK_SHIFT) || is_key_down(VK_LSHIFT) || is_key_down(VK_RSHIFT);
    let alt = is_key_down(VK_MENU) || is_key_down(VK_LMENU) || is_key_down(VK_RMENU);
    let win = is_key_down(VK_LWIN) || is_key_down(VK_RWIN);
    ctrl == spec.ctrl && shift == spec.shift && alt == spec.alt && win == spec.win
}

unsafe extern "system" fn mouse_hook_proc(code: i32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
    if code < 0 {
        return CallNextHookEx(None, code, wparam, lparam);
    }
    let Some(shared) = HOOK_SHARED.get() else {
        return CallNextHookEx(None, code, wparam, lparam);
    };

    let ms = &*(lparam.0 as *const MSLLHOOKSTRUCT);
    if ms.dwExtraInfo == RADIAL_INJECTED_EXTRA_INFO {
        return CallNextHookEx(None, code, wparam, lparam);
    }

    let msg = wparam.0 as u32;
    if !shared.is_open.load(Ordering::Relaxed)
        && !shared.has_pending_up_swallow.load(Ordering::Relaxed)
        && !shared.has_pending_hold.load(Ordering::Relaxed)
    {
        if shared.is_paused.load(Ordering::Relaxed) || shared.is_recording.load(Ordering::Relaxed) {
            return CallNextHookEx(None, code, wparam, lparam);
        }
        let want_m = msg == WM_MBUTTONDOWN
            && (shared.listen_mbutton.load(Ordering::Relaxed)
                || shared.listen_mbutton_hold.load(Ordering::Relaxed));
        let want_x = msg == WM_XBUTTONDOWN
            && (shared.listen_xbutton1.load(Ordering::Relaxed)
                || shared.listen_xbutton2.load(Ordering::Relaxed));
        if !want_m && !want_x {
            return CallNextHookEx(None, code, wparam, lparam);
        }
    }

    let pt_x = ms.pt.x;
    let pt_y = ms.pt.y;
    let xb = ((ms.mouseData >> 16) & 0xFFFF) as u16;

    let mut st = match shared.state.lock() {
        Ok(g) => g,
        Err(_) => return CallNextHookEx(None, code, wparam, lparam),
    };

    // If holding middle button and released BEFORE hold threshold: cancel hold & replay short click
    if msg == WM_MBUTTONUP
        && st.pending_hold.map(|h| h.source) == Some(HoldSource::MiddleMouse)
    {
        st.pending_hold = None;
        shared.has_pending_hold.store(false, Ordering::Release);
        shared.cancel_hold_deadline();
        let _ = shared.tx.send(HookMsg::ReplayShortMiddle);
        return LRESULT(1);
    }

    // If opened by holding middle button, releasing runs the hovered sector or closes if unselected
    if msg == WM_MBUTTONUP
        && st.open
        && st.active_hold_source == Some(HoldSource::MiddleMouse)
    {
        st.swallow_next_mbutton_up = false;
        shared.sync_swallow_atomic(&st);
        st.resolve_release_selection(pt_x, pt_y);
        confirm_or_close_wheel(&mut st, shared);
        return LRESULT(1);
    }

    // Swallow matching button-up events from previously swallowed button-down triggers
    if msg == WM_MBUTTONUP && st.swallow_next_mbutton_up {
        st.swallow_next_mbutton_up = false;
        shared.sync_swallow_atomic(&st);
        return LRESULT(1);
    }
    if msg == WM_LBUTTONUP && st.swallow_next_lbutton_up {
        st.swallow_next_lbutton_up = false;
        shared.sync_swallow_atomic(&st);
        return LRESULT(1);
    }
    if msg == WM_RBUTTONUP && st.swallow_next_rbutton_up {
        st.swallow_next_rbutton_up = false;
        shared.sync_swallow_atomic(&st);
        return LRESULT(1);
    }
    if msg == WM_XBUTTONUP && st.swallow_next_xbutton_up == Some(xb) {
        st.swallow_next_xbutton_up = None;
        shared.sync_swallow_atomic(&st);
        return LRESULT(1);
    }

    if !st.open {
        if shared.is_paused.load(Ordering::Relaxed) || shared.is_recording.load(Ordering::Relaxed) {
            return CallNextHookEx(None, code, wparam, lparam);
        }

        if msg == WM_MBUTTONDOWN && st.triggers_middle_hold {
            if st.pending_hold.is_some() {
                return LRESULT(1);
            }
            let fg_hwnd = GetForegroundWindow();
            if is_foreground_excluded(&st, fg_hwnd) {
                return CallNextHookEx(None, code, wparam, lparam);
            }
            st.next_hold_seq += 1;
            let seq = st.next_hold_seq;
            let hold_ms = st.hold_ms;
            st.pending_hold = Some(PendingHold {
                seq,
                source: HoldSource::MiddleMouse,
                prev_hwnd: fg_hwnd.0 as isize,
            });
            shared.has_pending_hold.store(true, Ordering::Release);
            shared.schedule_hold_deadline(seq, hold_ms);
            return LRESULT(1);
        }

        if msg == WM_MBUTTONDOWN && st.triggers_middle_double {
            let now = Instant::now();
            let double_window = Duration::from_millis(st.double_click_ms);
            let is_double = st
                .last_middle_down
                .map(|(prev_t, prev_x, prev_y)| {
                    let dist_sq = (pt_x - prev_x).pow(2) + (pt_y - prev_y).pow(2);
                    now.duration_since(prev_t) <= double_window && dist_sq <= 48 * 48
                })
                .unwrap_or(false);

            if is_double {
                st.last_middle_down = None;
                let fg_hwnd = GetForegroundWindow();
                if is_foreground_excluded(&st, fg_hwnd) {
                    return CallNextHookEx(None, code, wparam, lparam);
                }
                st.swallow_next_mbutton_up = true;
                shared.sync_swallow_atomic(&st);
                perform_open(&mut st, shared, pt_x, pt_y, fg_hwnd.0 as isize, None);
                return LRESULT(1);
            } else {
                st.last_middle_down = Some((now, pt_x, pt_y));
            }
        } else if msg == WM_XBUTTONDOWN
            && ((xb == 1 && st.triggers_xbutton1) || (xb == 2 && st.triggers_xbutton2))
        {
            let fg_hwnd = GetForegroundWindow();
            if !is_foreground_excluded(&st, fg_hwnd) {
                st.swallow_next_xbutton_up = Some(xb);
                shared.sync_swallow_atomic(&st);
                perform_open(&mut st, shared, pt_x, pt_y, fg_hwnd.0 as isize, None);
                return LRESULT(1);
            }
        }
        return CallNextHookEx(None, code, wparam, lparam);
    }

    // --- Wheel is currently OPEN ---
    match msg {
        WM_MOUSEMOVE => {
            let dx = (pt_x - st.center_x) as f64;
            let dy = (pt_y - st.center_y) as f64;
            let hit = cursor_slot_in_bounds(
                dx,
                dy,
                st.wheel_size_logical,
                st.deadzone_logical,
                st.dpi_scale,
                st.slots_count,
            );

            if st.selection_source == SelectionSource::Scroll {
                // Only hand selection back to cursor if the mouse moves significantly
                let moved_enough = st
                    .last_scroll_cursor
                    .map(|(sx, sy)| ((pt_x - sx) as f64).hypot((pt_y - sy) as f64) > 10.0 * st.dpi_scale)
                    .unwrap_or(true);
                if moved_enough {
                    if let Some((idx, angle)) = hit {
                        st.selection_source = SelectionSource::Cursor;
                        st.selected_index = Some(idx);
                        st.cursor_angle_deg = Some(angle);
                        st.last_emitted_angle_deg = Some(angle);
                        st.last_angle_emit = Instant::now();
                    } else {
                        st.selection_source = SelectionSource::None;
                        st.selected_index = None;
                        st.cursor_angle_deg = None;
                        st.last_emitted_angle_deg = None;
                    }
                    let _ = shared.tx.send(HookMsg::Update(st.payload()));
                }
            } else if let Some((idx, angle)) = hit {
                let slot_changed = st.selected_index != Some(idx)
                    || st.selection_source != SelectionSource::Cursor;
                let angle_delta = st
                    .last_emitted_angle_deg
                    .map(|prev| (((angle - prev + 540.0) % 360.0) - 180.0).abs())
                    .unwrap_or(999.0);
                let now = Instant::now();
                let should_emit = slot_changed
                    || (angle_delta >= 0.8
                        && now.duration_since(st.last_angle_emit) >= Duration::from_millis(8));

                st.selection_source = SelectionSource::Cursor;
                st.selected_index = Some(idx);
                st.cursor_angle_deg = Some(angle);
                if should_emit {
                    st.last_emitted_angle_deg = Some(angle);
                    st.last_angle_emit = now;
                    let _ = shared.tx.send(HookMsg::Update(st.payload()));
                }
            } else if st.selected_index.is_some() || st.selection_source != SelectionSource::None {
                st.selected_index = None;
                st.cursor_angle_deg = None;
                st.selection_source = SelectionSource::None;
                st.last_emitted_angle_deg = None;
                let _ = shared.tx.send(HookMsg::Update(st.payload()));
            }
            CallNextHookEx(None, code, wparam, lparam)
        }

        WM_MOUSEWHEEL => {
            let delta = ((ms.mouseData >> 16) & 0xFFFF) as i16 as i32;
            st.scroll_accum += delta;

            let count = st.slots_count;
            let mut stepped = false;
            while st.scroll_accum >= 120 {
                st.scroll_accum -= 120;
                // Scroll UP (away from user): counter-clockwise
                let next = match st.selected_index {
                    Some(cur) => (cur + count - 1) % count,
                    None => count - 1,
                };
                st.selected_index = Some(next);
                stepped = true;
            }
            while st.scroll_accum <= -120 {
                st.scroll_accum += 120;
                // Scroll DOWN (toward user): clockwise
                let next = match st.selected_index {
                    Some(cur) => (cur + 1) % count,
                    None => 0,
                };
                st.selected_index = Some(next);
                stepped = true;
            }

            if stepped {
                st.selection_source = SelectionSource::Scroll;
                st.last_scroll_cursor = Some((pt_x, pt_y));
                if let Some(idx) = st.selected_index {
                    let slice_deg = 360.0 / (count as f64);
                    st.cursor_angle_deg = Some((idx as f64) * slice_deg);
                }
                let _ = shared.tx.send(HookMsg::Update(st.payload()));
            }
            LRESULT(1) // Swallow wheel scroll so background window doesn't scroll
        }

        WM_LBUTTONDOWN => {
            // Option A: Left-click confirms selected slot (or cancels if inside deadzone)
            st.swallow_next_lbutton_up = true;
            shared.sync_swallow_atomic(&st);
            confirm_or_close_wheel(&mut st, shared);
            LRESULT(1)
        }

        WM_RBUTTONDOWN => {
            // Option A: Right-click cancels & closes
            st.swallow_next_rbutton_up = true;
            shared.sync_swallow_atomic(&st);
            close_wheel_state(&mut st, shared);
            LRESULT(1)
        }

        WM_MBUTTONDOWN => {
            // Ignore accidental quick triple-click within 200ms; after that middle-click can close
            st.swallow_next_mbutton_up = true;
            shared.sync_swallow_atomic(&st);
            if Instant::now().duration_since(st.opened_at) > Duration::from_millis(200) {
                close_wheel_state(&mut st, shared);
            }
            LRESULT(1)
        }

        WM_XBUTTONDOWN if (xb == 1 && st.triggers_xbutton1) || (xb == 2 && st.triggers_xbutton2) => {
            st.swallow_next_xbutton_up = Some(xb);
            shared.sync_swallow_atomic(&st);
            if Instant::now().duration_since(st.opened_at) > Duration::from_millis(200) {
                close_wheel_state(&mut st, shared);
            }
            LRESULT(1)
        }

        _ => CallNextHookEx(None, code, wparam, lparam),
    }
}

unsafe extern "system" fn keyboard_hook_proc(code: i32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
    if code < 0 {
        return CallNextHookEx(None, code, wparam, lparam);
    }
    let Some(shared) = HOOK_SHARED.get() else {
        return CallNextHookEx(None, code, wparam, lparam);
    };

    let is_open_now = shared.is_open.load(Ordering::Relaxed);
    if !is_open_now
        && !shared.has_pending_hold.load(Ordering::Relaxed)
        && !shared.has_pending_keyup_swallow.load(Ordering::Relaxed)
        && (shared.is_paused.load(Ordering::Relaxed)
            || shared.is_recording.load(Ordering::Relaxed)
            || (!shared.has_hotkey_trigger.load(Ordering::Relaxed)
                && !shared.has_key_hold_trigger.load(Ordering::Relaxed)))
    {
        return CallNextHookEx(None, code, wparam, lparam);
    }

    let msg = wparam.0 as u32;
    let kb = &*(lparam.0 as *const KBDLLHOOKSTRUCT);
    if (kb.flags.0 & LLKHF_INJECTED.0) != 0 || kb.dwExtraInfo == RADIAL_INJECTED_EXTRA_INFO {
        return CallNextHookEx(None, code, wparam, lparam);
    }

    if msg == WM_KEYUP || msg == WM_SYSKEYUP {
        if let Ok(mut st) = shared.state.lock() {
            if st.pending_hold.map(|h| h.source) == Some(HoldSource::Key(kb.vkCode)) {
                st.pending_hold = None;
                shared.has_pending_hold.store(false, Ordering::Release);
                shared.cancel_hold_deadline();
                let _ = shared.tx.send(HookMsg::ReplayShortKey(kb.vkCode));
                return LRESULT(1);
            }
            if st.open && st.active_hold_source == Some(HoldSource::Key(kb.vkCode)) {
                st.swallow_next_keyup_vk = None;
                shared.sync_swallow_atomic(&st);
                let (cx, cy) = win_actions::get_cursor_screen_pos();
                st.resolve_release_selection(cx, cy);
                confirm_or_close_wheel(&mut st, shared);
                return LRESULT(1);
            }
            if st.swallow_next_keyup_vk == Some(kb.vkCode) {
                st.swallow_next_keyup_vk = None;
                shared.sync_swallow_atomic(&st);
                return LRESULT(1);
            }
        }
        return CallNextHookEx(None, code, wparam, lparam);
    }

    if msg == WM_KEYDOWN || msg == WM_SYSKEYDOWN {
        if let Ok(mut st) = shared.state.lock() {
            if st.open {
                if kb.vkCode == VK_ESCAPE.0 as u32 {
                    close_wheel_state(&mut st, shared);
                    return LRESULT(1);
                }
                if st.active_hold_source == Some(HoldSource::Key(kb.vkCode)) {
                    // Swallow OS auto-repeat while user keeps holding the trigger key
                    return LRESULT(1);
                }
                if !st.trigger_hotkeys.is_empty()
                    && Instant::now().duration_since(st.opened_at) > Duration::from_millis(200)
                {
                    let matched_hotkey = st
                        .trigger_hotkeys
                        .iter()
                        .any(|spec| spec.vk == kb.vkCode && current_modifiers_match(*spec));
                    if matched_hotkey {
                        close_wheel_state(&mut st, shared);
                        return LRESULT(1);
                    }
                }
            } else if !shared.is_paused.load(Ordering::Relaxed)
                && !shared.is_recording.load(Ordering::Relaxed)
            {
                if st.pending_hold.map(|h| h.source) == Some(HoldSource::Key(kb.vkCode)) {
                    // Swallow OS key-repeat while waiting for long-press threshold
                    return LRESULT(1);
                }

                if st.trigger_hold_vks.contains(&kb.vkCode) {
                    let fg_hwnd = GetForegroundWindow();
                    if !is_foreground_excluded(&st, fg_hwnd) {
                        st.next_hold_seq += 1;
                        let seq = st.next_hold_seq;
                        let hold_ms = st.hold_ms;
                        st.pending_hold = Some(PendingHold {
                            seq,
                            source: HoldSource::Key(kb.vkCode),
                            prev_hwnd: fg_hwnd.0 as isize,
                        });
                        shared.has_pending_hold.store(true, Ordering::Release);
                        shared.schedule_hold_deadline(seq, hold_ms);
                        return LRESULT(1);
                    }
                }

                if !st.trigger_hotkeys.is_empty() {
                    let matched_hotkey = st
                        .trigger_hotkeys
                        .iter()
                        .any(|spec| spec.vk == kb.vkCode && current_modifiers_match(*spec));
                    if matched_hotkey {
                        let fg_hwnd = GetForegroundWindow();
                        if !is_foreground_excluded(&st, fg_hwnd) {
                            let (cx, cy) = win_actions::get_cursor_screen_pos();
                            perform_open(&mut st, shared, cx, cy, fg_hwnd.0 as isize, None);
                            return LRESULT(1);
                        }
                    }
                }
            }
        }
    }

    CallNextHookEx(None, code, wparam, lparam)
}

#[allow(dead_code)]
fn _keep_unused(_: *mut c_void) {}

#[cfg(test)]
mod tests {
    use super::{
        angle_to_slot, cursor_slot_in_bounds, HoldSource, HookMsg, HookState, SelectionSource,
    };
    use crate::config::WheelConfig;

    #[test]
    fn angle_maps_cardinals_and_wrap_correctly_for_8_slots() {
        assert_eq!(angle_to_slot(0.0, -100.0, 8).0, 0); // North
        assert_eq!(angle_to_slot(100.0, -100.0, 8).0, 1); // NE
        assert_eq!(angle_to_slot(100.0, 0.0, 8).0, 2); // East
        assert_eq!(angle_to_slot(100.0, 100.0, 8).0, 3); // SE
        assert_eq!(angle_to_slot(0.0, 100.0, 8).0, 4); // South
        assert_eq!(angle_to_slot(-100.0, 100.0, 8).0, 5); // SW
        assert_eq!(angle_to_slot(-100.0, 0.0, 8).0, 6); // West
        assert_eq!(angle_to_slot(-100.0, -100.0, 8).0, 7); // NW
        // Slight counter-clockwise from North should still stay in slot 0
        assert_eq!(angle_to_slot(-10.0, -100.0, 8).0, 0);
    }

    #[test]
    fn angle_maps_correctly_for_4_and_12_slots() {
        assert_eq!(angle_to_slot(0.0, -50.0, 4).0, 0);
        assert_eq!(angle_to_slot(50.0, 0.0, 4).0, 1);
        assert_eq!(angle_to_slot(0.0, 50.0, 4).0, 2);
        assert_eq!(angle_to_slot(-50.0, 0.0, 4).0, 3);

        assert_eq!(angle_to_slot(0.0, -50.0, 12).0, 0);
        assert_eq!(angle_to_slot(50.0, 0.0, 12).0, 3);
        assert_eq!(angle_to_slot(0.0, 50.0, 12).0, 6);
        assert_eq!(angle_to_slot(-50.0, 0.0, 12).0, 9);
    }

    #[test]
    fn cursor_outside_wheel_or_inside_deadzone_selects_nothing() {
        // Default wheel_size 460 -> outer radius ~232 logical px
        assert_eq!(cursor_slot_in_bounds(0.0, -20.0, 460.0, 42.0, 1.0, 8), None);
        assert_eq!(cursor_slot_in_bounds(0.0, -150.0, 460.0, 42.0, 1.0, 8).map(|v| v.0), Some(0));
        assert_eq!(cursor_slot_in_bounds(150.0, 0.0, 460.0, 42.0, 1.0, 8).map(|v| v.0), Some(2));
        // Outside outer rim (> 232px at 100% DPI)
        assert_eq!(cursor_slot_in_bounds(0.0, -260.0, 460.0, 42.0, 1.0, 8), None);
        assert_eq!(cursor_slot_in_bounds(200.0, 200.0, 460.0, 42.0, 1.0, 8), None);
        // At 150% DPI scaling, 260 physical px is ~173 logical px -> still inside wheel
        assert_eq!(cursor_slot_in_bounds(0.0, -260.0, 460.0, 42.0, 1.5, 8).map(|v| v.0), Some(0));
        // Outside outer rim at 150% DPI (> 232 * 1.5 = 348 physical px)
        assert_eq!(cursor_slot_in_bounds(0.0, -370.0, 460.0, 42.0, 1.5, 8), None);
    }

    #[test]
    fn hold_release_confirms_hovered_slot_or_closes_when_unselected() {
        let mut st = HookState::from_config(&WheelConfig::default());
        st.open = true;
        st.active_hold_source = Some(HoldSource::MiddleMouse);
        st.center_x = 500;
        st.center_y = 500;
        st.prev_foreground_hwnd = 42;

        // Release inside East sector (slot 2) -> Confirm(2) and resets open state
        st.resolve_release_selection(640, 500);
        match st.take_confirm_or_close() {
            HookMsg::Confirm {
                slot_index,
                prev_hwnd,
            } => {
                assert_eq!(slot_index, 2);
                assert_eq!(prev_hwnd, 42);
            }
            _ => panic!("expected HookMsg::Confirm when released over sector 2"),
        }
        assert!(!st.open);
        assert_eq!(st.active_hold_source, None);

        // Release inside center deadzone -> Close without running anything
        st.open = true;
        st.active_hold_source = Some(HoldSource::Key(0x77));
        st.resolve_release_selection(510, 510);
        assert!(matches!(st.take_confirm_or_close(), HookMsg::Close));
        assert!(!st.open);

        // Release outside outer wheel rim -> Close without running anything
        st.open = true;
        st.active_hold_source = Some(HoldSource::Key(0x77));
        st.resolve_release_selection(900, 500);
        assert!(matches!(st.take_confirm_or_close(), HookMsg::Close));

        // Scroll selection made while holding is preserved even if cursor stays in deadzone
        st.open = true;
        st.active_hold_source = Some(HoldSource::MiddleMouse);
        st.selection_source = SelectionSource::Scroll;
        st.selected_index = Some(5);
        st.resolve_release_selection(500, 500);
        assert!(matches!(
            st.take_confirm_or_close(),
            HookMsg::Confirm { slot_index: 5, .. }
        ));
    }
}
