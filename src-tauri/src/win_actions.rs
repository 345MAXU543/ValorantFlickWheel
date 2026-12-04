use crate::config::{normalize_process_name, SlotAction};
use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use serde::Serialize;
use std::collections::HashSet;
use std::ffi::c_void;
use std::os::windows::process::CommandExt;
use std::path::Path;
use std::process::Command;
use std::ptr::{copy_nonoverlapping, null_mut};
use std::thread;
use std::time::Duration;
use windows::core::{BOOL, PCWSTR};
use windows::Win32::Foundation::{
    CloseHandle, GlobalFree, ERROR_FILE_NOT_FOUND, HANDLE, HGLOBAL, HWND, LPARAM, POINT, RECT,
    WPARAM,
};
use windows::Win32::Graphics::Gdi::{
    CreateCompatibleDC, CreateDIBSection, DeleteDC, DeleteObject, GetMonitorInfoW,
    MonitorFromWindow, SelectObject, BITMAPINFO, BITMAPINFOHEADER, BI_RGB, DIB_RGB_COLORS, HBRUSH,
    HDC, MONITORINFO, MONITOR_DEFAULTTONEAREST,
};
use windows::Win32::Storage::FileSystem::FILE_ATTRIBUTE_NORMAL;
use windows::Win32::System::Com::{
    CoInitializeEx, CoUninitialize, COINIT_APARTMENTTHREADED, COINIT_DISABLE_OLE1DDE,
};
use windows::Win32::System::DataExchange::{
    CloseClipboard, EmptyClipboard, GetClipboardData, OpenClipboard, SetClipboardData,
};
use windows::Win32::System::Memory::{
    GlobalAlloc, GlobalLock, GlobalSize, GlobalUnlock, GMEM_MOVEABLE,
};
use windows::Win32::System::Ole::CF_UNICODETEXT;
use windows::Win32::System::Registry::{
    RegCloseKey, RegDeleteValueW, RegOpenKeyExW, RegSetValueExW, HKEY, HKEY_CURRENT_USER,
    KEY_SET_VALUE, REG_SZ,
};
use windows::Win32::System::Shutdown::LockWorkStation;
use windows::Win32::System::Threading::{
    AttachThreadInput, GetCurrentThreadId, OpenProcess, QueryFullProcessImageNameW,
    PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION,
};
use windows::Win32::UI::Input::KeyboardAndMouse::{
    SendInput, INPUT, INPUT_0, INPUT_KEYBOARD, INPUT_MOUSE, KEYBDINPUT, KEYBD_EVENT_FLAGS,
    KEYEVENTF_EXTENDEDKEY, KEYEVENTF_KEYUP, KEYEVENTF_UNICODE, MOUSEEVENTF_MIDDLEDOWN,
    MOUSEEVENTF_MIDDLEUP, MOUSEINPUT, VIRTUAL_KEY, VK_ADD, VK_BACK, VK_CAPITAL, VK_CONTROL,
    VK_DELETE, VK_DOWN, VK_END, VK_ESCAPE, VK_F1, VK_F10, VK_F11, VK_F12, VK_F2, VK_F3, VK_F4,
    VK_F5, VK_F6, VK_F7, VK_F8, VK_F9, VK_HOME, VK_INSERT, VK_LCONTROL, VK_LEFT, VK_LMENU,
    VK_LSHIFT, VK_LWIN, VK_MEDIA_NEXT_TRACK, VK_MEDIA_PLAY_PAUSE, VK_MEDIA_PREV_TRACK, VK_MENU,
    VK_NEXT, VK_OEM_1, VK_OEM_2, VK_OEM_3, VK_OEM_4, VK_OEM_5, VK_OEM_6, VK_OEM_7, VK_OEM_COMMA,
    VK_OEM_MINUS, VK_OEM_PERIOD, VK_OEM_PLUS, VK_PRIOR, VK_RETURN, VK_RIGHT, VK_RWIN, VK_SHIFT,
    VK_SNAPSHOT, VK_SPACE, VK_SUBTRACT, VK_TAB, VK_UP, VK_VOLUME_DOWN, VK_VOLUME_MUTE,
    VK_VOLUME_UP,
};

pub const RADIAL_INJECTED_EXTRA_INFO: usize = 0x5257_484B;
use windows::Win32::UI::Shell::{
    SHGetFileInfoW, ShellExecuteW, SHFILEINFOW, SHGFI_ICON, SHGFI_LARGEICON,
};
use windows::Win32::UI::WindowsAndMessaging::{
    DestroyIcon, DrawIconEx, EnumWindows, GetClassNameW, GetForegroundWindow, GetWindowLongW,
    GetWindowRect, GetWindowTextLengthW, GetWindowTextW, GetWindowThreadProcessId,
    IsWindowVisible, PrivateExtractIconsW, SetForegroundWindow, DI_NORMAL, GWL_EXSTYLE, GWL_STYLE,
    HICON, SW_SHOWNORMAL, WS_CAPTION, WS_EX_TOOLWINDOW,
};

fn to_wide_null(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

pub fn extract_file_icon_data_url(path: &str) -> Result<String, String> {
    let trimmed = path.trim().trim_matches('"');
    if trimmed.is_empty() {
        return Err("Empty path".to_string());
    }
    if !Path::new(trimmed).exists() {
        return Err(format!("找不到路徑: {trimmed}"));
    }

    unsafe {
        let com_hr = CoInitializeEx(None, COINIT_APARTMENTTHREADED | COINIT_DISABLE_OLE1DDE);
        let com_initialized = com_hr.is_ok();

        let wide_path = to_wide_null(trimmed);
        let mut hicon = HICON::default();
        let mut icon_size: i32 = 64;

        let ext = Path::new(trimmed)
            .extension()
            .and_then(|e| e.to_str())
            .map(|e| e.to_ascii_lowercase())
            .unwrap_or_default();

        if matches!(ext.as_str(), "exe" | "dll" | "ico") && wide_path.len() <= 260 {
            let mut path_buf = [0u16; 260];
            path_buf[..wide_path.len()].copy_from_slice(&wide_path);
            let mut extracted = [HICON::default(); 1];
            let mut ids = [0u32; 1];
            let count = PrivateExtractIconsW(
                &path_buf,
                0,
                icon_size,
                icon_size,
                Some(&mut extracted),
                Some(ids.as_mut_ptr()),
                0,
            );
            if count != u32::MAX && count >= 1 && !extracted[0].is_invalid() {
                hicon = extracted[0];
            }
        }

        if hicon.is_invalid() {
            icon_size = 48;
            let mut sfi = SHFILEINFOW::default();
            let res = SHGetFileInfoW(
                PCWSTR(wide_path.as_ptr()),
                FILE_ATTRIBUTE_NORMAL,
                Some(&mut sfi),
                std::mem::size_of::<SHFILEINFOW>() as u32,
                SHGFI_ICON | SHGFI_LARGEICON,
            );
            if res == 0 || sfi.hIcon.is_invalid() {
                if com_initialized {
                    CoUninitialize();
                }
                return Err(format!("無法擷取檔案圖示: {trimmed}"));
            }
            hicon = sfi.hIcon;
        }

        let png_bytes = hicon_to_png(hicon, icon_size);
        let _ = DestroyIcon(hicon);
        if com_initialized {
            CoUninitialize();
        }
        let bytes = png_bytes?;
        Ok(format!("data:image/png;base64,{}", BASE64.encode(bytes)))
    }
}

unsafe fn hicon_to_png(hicon: HICON, size: i32) -> Result<Vec<u8>, String> {
    let hdc_mem: HDC = CreateCompatibleDC(None);
    if hdc_mem.is_invalid() {
        return Err("CreateCompatibleDC failed".to_string());
    }

    let bmi = BITMAPINFO {
        bmiHeader: BITMAPINFOHEADER {
            biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
            biWidth: size,
            biHeight: -size,
            biPlanes: 1,
            biBitCount: 32,
            biCompression: BI_RGB.0,
            biSizeImage: 0,
            biXPelsPerMeter: 0,
            biYPelsPerMeter: 0,
            biClrUsed: 0,
            biClrImportant: 0,
        },
        bmiColors: [Default::default(); 1],
    };

    let mut bits_ptr: *mut c_void = null_mut();
    let hbm = CreateDIBSection(
        Some(hdc_mem),
        &bmi,
        DIB_RGB_COLORS,
        &mut bits_ptr,
        None,
        0,
    )
    .map_err(|e| {
        let _ = DeleteDC(hdc_mem);
        format!("CreateDIBSection failed: {e}")
    })?;

    let old_obj = SelectObject(hdc_mem, hbm.into());

    let pixel_count = (size * size) as usize;
    let slice = std::slice::from_raw_parts_mut(bits_ptr as *mut u8, pixel_count * 4);
    slice.fill(0);

    let draw_res = DrawIconEx(
        hdc_mem,
        0,
        0,
        hicon,
        size,
        size,
        0,
        None::<HBRUSH>,
        DI_NORMAL,
    );

    let mut rgba = Vec::with_capacity(pixel_count * 4);
    if draw_res.is_ok() {
        for chunk in slice.chunks_exact(4) {
            // BGRA -> RGBA
            rgba.push(chunk[2]);
            rgba.push(chunk[1]);
            rgba.push(chunk[0]);
            rgba.push(chunk[3]);
        }
    }

    SelectObject(hdc_mem, old_obj);
    let _ = DeleteObject(hbm.into());
    let _ = DeleteDC(hdc_mem);

    draw_res.map_err(|e| format!("DrawIconEx failed: {e}"))?;

    let mut out = Vec::new();
    {
        let mut encoder = png::Encoder::new(&mut out, size as u32, size as u32);
        encoder.set_color(png::ColorType::Rgba);
        encoder.set_depth(png::BitDepth::Eight);
        let mut writer = encoder
            .write_header()
            .map_err(|e| format!("PNG header error: {e}"))?;
        writer
            .write_image_data(&rgba)
            .map_err(|e| format!("PNG write error: {e}"))?;
    }
    Ok(out)
}

pub fn execute_action(action: &SlotAction, prev_hwnd: isize) {
    let target = action.target.trim();
    match action.action_type.as_str() {
        "app" => {
            if target.is_empty() {
                return;
            }
            let args = action.args.as_deref().unwrap_or("").trim();
            shell_open(target, args);
        }
        "url" => {
            if target.is_empty() {
                return;
            }
            let url = if target.contains("://") {
                target.to_string()
            } else {
                format!("https://{target}")
            };
            shell_open(&url, "");
        }
        "shortcut" => {
            if target.is_empty() {
                return;
            }
            restore_foreground(prev_hwnd);
            thread::sleep(Duration::from_millis(24));
            send_shortcut_combo(target);
        }
        "system" => {
            execute_system_action(target, prev_hwnd);
        }
        "command" => {
            if target.is_empty() {
                return;
            }
            const CREATE_NO_WINDOW: u32 = 0x0800_0000;
            let _ = Command::new("powershell.exe")
                .args(["-NoProfile", "-WindowStyle", "Hidden", "-Command", target])
                .creation_flags(CREATE_NO_WINDOW)
                .spawn();
        }
        "text" => {
            if action.target.is_empty() {
                return;
            }
            restore_foreground(prev_hwnd);
            thread::sleep(Duration::from_millis(28));
            let mode = action.text_mode.as_deref().unwrap_or("unicode");
            if mode == "paste" {
                paste_text_preserving_clipboard(&action.target);
            } else {
                send_unicode_text(&action.target);
            }
            if action.press_enter.unwrap_or(false) {
                thread::sleep(Duration::from_millis(20));
                send_single_vk(VK_RETURN);
            }
        }
        _ => {}
    }
}

fn shell_open(target: &str, args: &str) {
    let op = to_wide_null("open");
    let file = to_wide_null(target);
    let params = to_wide_null(args);
    unsafe {
        ShellExecuteW(
            None,
            PCWSTR(op.as_ptr()),
            PCWSTR(file.as_ptr()),
            if args.is_empty() {
                PCWSTR::null()
            } else {
                PCWSTR(params.as_ptr())
            },
            PCWSTR::null(),
            SW_SHOWNORMAL,
        );
    }
}

fn restore_foreground(prev_hwnd: isize) {
    if prev_hwnd == 0 {
        return;
    }
    unsafe {
        let target_hwnd = HWND(prev_hwnd as *mut c_void);
        let cur_fg = GetForegroundWindow();
        if cur_fg == target_hwnd {
            return;
        }
        let target_tid = GetWindowThreadProcessId(target_hwnd, None);
        let cur_tid = GetCurrentThreadId();
        if target_tid != 0 && target_tid != cur_tid {
            let _ = AttachThreadInput(cur_tid, target_tid, true);
            let _ = SetForegroundWindow(target_hwnd);
            let _ = AttachThreadInput(cur_tid, target_tid, false);
        } else {
            let _ = SetForegroundWindow(target_hwnd);
        }
    }
}

fn execute_system_action(target: &str, prev_hwnd: isize) {
    match target {
        "volume_up" => send_single_vk(VK_VOLUME_UP),
        "volume_down" => send_single_vk(VK_VOLUME_DOWN),
        "volume_mute" => send_single_vk(VK_VOLUME_MUTE),
        "media_play_pause" => send_single_vk(VK_MEDIA_PLAY_PAUSE),
        "media_next" => send_single_vk(VK_MEDIA_NEXT_TRACK),
        "media_prev" => send_single_vk(VK_MEDIA_PREV_TRACK),
        "screenshot" => {
            restore_foreground(prev_hwnd);
            thread::sleep(Duration::from_millis(20));
            send_shortcut_combo("Win+Shift+S");
        }
        "task_manager" => send_shortcut_combo("Ctrl+Shift+Esc"),
        "lock_screen" => unsafe {
            let _ = LockWorkStation();
        },
        _ => {}
    }
}

fn send_single_vk(vk: VIRTUAL_KEY) {
    let inputs = [make_key_input(vk, false), make_key_input(vk, true)];
    unsafe {
        SendInput(&inputs, std::mem::size_of::<INPUT>() as i32);
    }
}

fn send_shortcut_combo(combo: &str) {
    let mut keys: Vec<VIRTUAL_KEY> = Vec::new();
    for raw_part in combo.split('+') {
        let token = raw_part.trim();
        if token.is_empty() {
            continue;
        }
        if let Some(vk) = parse_virtual_key(token) {
            keys.push(vk);
        }
    }
    if keys.is_empty() {
        return;
    }

    let mut inputs = Vec::with_capacity(keys.len() * 2);
    for &vk in &keys {
        inputs.push(make_key_input(vk, false));
    }
    for &vk in keys.iter().rev() {
        inputs.push(make_key_input(vk, true));
    }

    unsafe {
        SendInput(&inputs, std::mem::size_of::<INPUT>() as i32);
    }
}

fn is_extended_vk(vk: VIRTUAL_KEY) -> bool {
    matches!(
        vk,
        VK_LWIN
            | VK_RWIN
            | VK_INSERT
            | VK_DELETE
            | VK_HOME
            | VK_END
            | VK_PRIOR
            | VK_NEXT
            | VK_LEFT
            | VK_RIGHT
            | VK_UP
            | VK_DOWN
            | VK_SNAPSHOT
            | VK_VOLUME_UP
            | VK_VOLUME_DOWN
            | VK_VOLUME_MUTE
            | VK_MEDIA_PLAY_PAUSE
            | VK_MEDIA_NEXT_TRACK
            | VK_MEDIA_PREV_TRACK
    )
}

fn make_key_input(vk: VIRTUAL_KEY, key_up: bool) -> INPUT {
    let mut flags = KEYBD_EVENT_FLAGS(0);
    if is_extended_vk(vk) {
        flags |= KEYEVENTF_EXTENDEDKEY;
    }
    if key_up {
        flags |= KEYEVENTF_KEYUP;
    }

    INPUT {
        r#type: INPUT_KEYBOARD,
        Anonymous: INPUT_0 {
            ki: KEYBDINPUT {
                wVk: vk,
                wScan: 0,
                dwFlags: flags,
                time: 0,
                dwExtraInfo: RADIAL_INJECTED_EXTRA_INFO,
            },
        },
    }
}

pub fn replay_short_middle_click() {
    let inputs = [
        INPUT {
            r#type: INPUT_MOUSE,
            Anonymous: INPUT_0 {
                mi: MOUSEINPUT {
                    dx: 0,
                    dy: 0,
                    mouseData: 0,
                    dwFlags: MOUSEEVENTF_MIDDLEDOWN,
                    time: 0,
                    dwExtraInfo: RADIAL_INJECTED_EXTRA_INFO,
                },
            },
        },
        INPUT {
            r#type: INPUT_MOUSE,
            Anonymous: INPUT_0 {
                mi: MOUSEINPUT {
                    dx: 0,
                    dy: 0,
                    mouseData: 0,
                    dwFlags: MOUSEEVENTF_MIDDLEUP,
                    time: 0,
                    dwExtraInfo: RADIAL_INJECTED_EXTRA_INFO,
                },
            },
        },
    ];
    unsafe {
        SendInput(&inputs, std::mem::size_of::<INPUT>() as i32);
    }
}

pub fn replay_short_key_tap(vk: u32) {
    let key = VIRTUAL_KEY(vk as u16);
    let inputs = [make_key_input(key, false), make_key_input(key, true)];
    unsafe {
        SendInput(&inputs, std::mem::size_of::<INPUT>() as i32);
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct HotkeySpec {
    pub ctrl: bool,
    pub shift: bool,
    pub alt: bool,
    pub win: bool,
    pub vk: u32,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RunningAppInfo {
    pub process_name: String,
    pub title: String,
}

fn make_unicode_input(scan: u16, key_up: bool) -> INPUT {
    let mut flags = KEYEVENTF_UNICODE;
    if key_up {
        flags |= KEYEVENTF_KEYUP;
    }
    INPUT {
        r#type: INPUT_KEYBOARD,
        Anonymous: INPUT_0 {
            ki: KEYBDINPUT {
                wVk: VIRTUAL_KEY(0),
                wScan: scan,
                dwFlags: flags,
                time: 0,
                dwExtraInfo: RADIAL_INJECTED_EXTRA_INFO,
            },
        },
    }
}

fn send_unicode_text(raw: &str) {
    let normalized = raw.replace("\r\n", "\n");
    let mut inputs: Vec<INPUT> = Vec::with_capacity(normalized.len() * 2);
    let mut utf16_buf = [0u16; 2];

    for ch in normalized.chars() {
        if ch == '\n' {
            inputs.push(make_key_input(VK_RETURN, false));
            inputs.push(make_key_input(VK_RETURN, true));
        } else if ch == '\t' {
            inputs.push(make_key_input(VK_TAB, false));
            inputs.push(make_key_input(VK_TAB, true));
        } else {
            let units = ch.encode_utf16(&mut utf16_buf);
            for &unit in units.iter() {
                inputs.push(make_unicode_input(unit, false));
                inputs.push(make_unicode_input(unit, true));
            }
        }
    }

    for chunk in inputs.chunks(64) {
        unsafe {
            SendInput(chunk, std::mem::size_of::<INPUT>() as i32);
        }
        if inputs.len() > 64 {
            thread::sleep(Duration::from_millis(2));
        }
    }
}

struct ClipboardGuard;
impl Drop for ClipboardGuard {
    fn drop(&mut self) {
        unsafe {
            let _ = CloseClipboard();
        }
    }
}

unsafe fn open_clipboard_with_retry() -> Option<ClipboardGuard> {
    for _ in 0..8 {
        if OpenClipboard(None).is_ok() {
            return Some(ClipboardGuard);
        }
        thread::sleep(Duration::from_millis(8));
    }
    None
}

unsafe fn read_clipboard_unicode() -> Option<Vec<u16>> {
    let _guard = open_clipboard_with_retry()?;
    let handle = GetClipboardData(CF_UNICODETEXT.0 as u32).ok()?;
    let hglobal = HGLOBAL(handle.0);
    let size = GlobalSize(hglobal);
    if size < 2 {
        return None;
    }
    let ptr = GlobalLock(hglobal) as *const u16;
    if ptr.is_null() {
        return None;
    }
    let max_u16 = size / 2;
    let slice = std::slice::from_raw_parts(ptr, max_u16);
    let null_pos = slice.iter().position(|&c| c == 0).unwrap_or(slice.len());
    let mut copy = slice[..null_pos].to_vec();
    copy.push(0);
    let _ = GlobalUnlock(hglobal);
    Some(copy)
}

unsafe fn write_clipboard_unicode(wide_null: &[u16]) -> bool {
    let Some(_guard) = open_clipboard_with_retry() else {
        return false;
    };
    if EmptyClipboard().is_err() {
        return false;
    }
    let bytes_len = wide_null.len() * std::mem::size_of::<u16>();
    let Ok(hmem) = GlobalAlloc(GMEM_MOVEABLE, bytes_len) else {
        return false;
    };
    let dst = GlobalLock(hmem) as *mut u16;
    if dst.is_null() {
        let _ = GlobalFree(Some(hmem));
        return false;
    }
    copy_nonoverlapping(wide_null.as_ptr(), dst, wide_null.len());
    let _ = GlobalUnlock(hmem);

    if SetClipboardData(CF_UNICODETEXT.0 as u32, Some(HANDLE(hmem.0))).is_err() {
        let _ = GlobalFree(Some(hmem));
        return false;
    }
    true
}

fn paste_text_preserving_clipboard(raw: &str) {
    let prev = unsafe { read_clipboard_unicode() };
    let wide = to_wide_null(raw);
    let ok = unsafe { write_clipboard_unicode(&wide) };
    if !ok {
        send_unicode_text(raw);
        return;
    }

    thread::sleep(Duration::from_millis(12));
    send_shortcut_combo("Ctrl+V");

    if let Some(prev_wide) = prev {
        thread::sleep(Duration::from_millis(120));
        unsafe {
            let _ = write_clipboard_unicode(&prev_wide);
        }
    }
}

pub fn parse_virtual_key(token: &str) -> Option<VIRTUAL_KEY> {
    let upper = token.trim().to_ascii_uppercase();
    if upper.len() == 1 {
        let ch = upper.as_bytes()[0];
        if ch.is_ascii_alphanumeric() {
            return Some(VIRTUAL_KEY(ch as u16));
        }
        return match ch {
            b';' => Some(VK_OEM_1),
            b'/' => Some(VK_OEM_2),
            b'`' => Some(VK_OEM_3),
            b'[' => Some(VK_OEM_4),
            b'\\' => Some(VK_OEM_5),
            b']' => Some(VK_OEM_6),
            b'\'' => Some(VK_OEM_7),
            b',' => Some(VK_OEM_COMMA),
            b'-' => Some(VK_OEM_MINUS),
            b'.' => Some(VK_OEM_PERIOD),
            b'=' => Some(VK_OEM_PLUS),
            _ => None,
        };
    }
    match upper.as_str() {
        "CTRL" | "CONTROL" | "LCTRL" => Some(VK_CONTROL),
        "LCONTROL" => Some(VK_LCONTROL),
        "SHIFT" => Some(VK_SHIFT),
        "LSHIFT" => Some(VK_LSHIFT),
        "ALT" | "MENU" => Some(VK_MENU),
        "LALT" => Some(VK_LMENU),
        "WIN" | "META" | "SUPER" | "LWIN" => Some(VK_LWIN),
        "RWIN" => Some(VK_RWIN),
        "ENTER" | "RETURN" => Some(VK_RETURN),
        "ESC" | "ESCAPE" => Some(VK_ESCAPE),
        "SPACE" | "SPACEBAR" => Some(VK_SPACE),
        "TAB" => Some(VK_TAB),
        "BACKSPACE" | "BACK" => Some(VK_BACK),
        "CAPS" | "CAPSLOCK" => Some(VK_CAPITAL),
        "INS" | "INSERT" => Some(VK_INSERT),
        "DEL" | "DELETE" => Some(VK_DELETE),
        "HOME" => Some(VK_HOME),
        "END" => Some(VK_END),
        "PGUP" | "PAGEUP" => Some(VK_PRIOR),
        "PGDN" | "PAGEDOWN" => Some(VK_NEXT),
        "UP" | "ARROWUP" => Some(VK_UP),
        "DOWN" | "ARROWDOWN" => Some(VK_DOWN),
        "LEFT" | "ARROWLEFT" => Some(VK_LEFT),
        "RIGHT" | "ARROWRIGHT" => Some(VK_RIGHT),
        "PRINTSCREEN" | "SNAPSHOT" | "PRTSC" => Some(VK_SNAPSHOT),
        "PLUS" => Some(VK_ADD),
        "MINUS" => Some(VK_SUBTRACT),
        "BACKQUOTE" => Some(VK_OEM_3),
        "F1" => Some(VK_F1),
        "F2" => Some(VK_F2),
        "F3" => Some(VK_F3),
        "F4" => Some(VK_F4),
        "F5" => Some(VK_F5),
        "F6" => Some(VK_F6),
        "F7" => Some(VK_F7),
        "F8" => Some(VK_F8),
        "F9" => Some(VK_F9),
        "F10" => Some(VK_F10),
        "F11" => Some(VK_F11),
        "F12" => Some(VK_F12),
        _ => None,
    }
}

pub fn parse_hotkey_spec(combo: &str) -> Option<HotkeySpec> {
    let mut spec = HotkeySpec {
        ctrl: false,
        shift: false,
        alt: false,
        win: false,
        vk: 0,
    };
    let mut main_vk: Option<u32> = None;

    for raw in combo.split('+') {
        let tok = raw.trim();
        if tok.is_empty() {
            continue;
        }
        match tok.to_ascii_uppercase().as_str() {
            "CTRL" | "CONTROL" | "LCTRL" | "LCONTROL" => spec.ctrl = true,
            "SHIFT" | "LSHIFT" => spec.shift = true,
            "ALT" | "MENU" | "LALT" => spec.alt = true,
            "WIN" | "META" | "SUPER" | "LWIN" | "RWIN" => spec.win = true,
            _ => {
                if let Some(vk) = parse_virtual_key(tok) {
                    main_vk = Some(vk.0 as u32);
                }
            }
        }
    }

    spec.vk = main_vk?;
    Some(spec)
}

struct HandleGuard(HANDLE);
impl Drop for HandleGuard {
    fn drop(&mut self) {
        if !self.0.is_invalid() {
            unsafe {
                let _ = CloseHandle(self.0);
            }
        }
    }
}

struct HkeyGuard(HKEY);
impl Drop for HkeyGuard {
    fn drop(&mut self) {
        if !self.0.is_invalid() {
            unsafe {
                let _ = RegCloseKey(self.0);
            }
        }
    }
}

pub fn process_name_for_hwnd(hwnd: HWND) -> Option<String> {
    if hwnd.0.is_null() {
        return None;
    }
    let mut pid = 0u32;
    unsafe {
        GetWindowThreadProcessId(hwnd, Some(&mut pid));
        if pid == 0 {
            return None;
        }
        let proc_handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
        let _guard = HandleGuard(proc_handle);
        let mut buf = [0u16; 1024];
        let mut len = buf.len() as u32;
        if QueryFullProcessImageNameW(
            proc_handle,
            PROCESS_NAME_WIN32,
            windows::core::PWSTR(buf.as_mut_ptr()),
            &mut len,
        )
        .is_err()
        {
            return None;
        }
        let full = String::from_utf16_lossy(&buf[..len as usize]);
        normalize_process_name(&full)
    }
}

pub fn is_foreground_fullscreen(hwnd: HWND) -> bool {
    if hwnd.0.is_null() {
        return false;
    }
    unsafe {
        let mut cls_buf = [0u16; 64];
        let cls_len = GetClassNameW(hwnd, &mut cls_buf);
        if cls_len > 0 {
            let cls = String::from_utf16_lossy(&cls_buf[..cls_len as usize]);
            if matches!(
                cls.as_str(),
                "Progman" | "WorkerW" | "Shell_TrayWnd" | "Shell_SecondaryTrayWnd"
            ) {
                return false;
            }
        }

        // Ignore standard decorated desktop windows with a title bar (maximized apps aren't fullscreen)
        let style = GetWindowLongW(hwnd, GWL_STYLE);
        if (style & WS_CAPTION.0 as i32) == WS_CAPTION.0 as i32 {
            return false;
        }

        let mut rc = RECT::default();
        if GetWindowRect(hwnd, &mut rc).is_err() {
            return false;
        }
        let hmon = MonitorFromWindow(hwnd, MONITOR_DEFAULTTONEAREST);
        let mut mi = MONITORINFO {
            cbSize: std::mem::size_of::<MONITORINFO>() as u32,
            ..Default::default()
        };
        if !GetMonitorInfoW(hmon, &mut mi).as_bool() {
            return false;
        }
        let m = mi.rcMonitor;
        rc.left <= m.left && rc.top <= m.top && rc.right >= m.right && rc.bottom >= m.bottom
    }
}

pub fn list_running_window_apps() -> Vec<RunningAppInfo> {
    struct EnumCtx {
        seen: HashSet<String>,
        items: Vec<RunningAppInfo>,
        self_name: Option<String>,
    }

    unsafe extern "system" fn enum_proc(hwnd: HWND, lparam: LPARAM) -> BOOL {
        if !IsWindowVisible(hwnd).as_bool() {
            return BOOL(1);
        }
        let ex_style = GetWindowLongW(hwnd, GWL_EXSTYLE);
        if (ex_style & WS_EX_TOOLWINDOW.0 as i32) != 0 {
            return BOOL(1);
        }
        let title_len = GetWindowTextLengthW(hwnd);
        if title_len <= 0 {
            return BOOL(1);
        }
        let mut title_buf = vec![0u16; (title_len + 1) as usize];
        let read_len = GetWindowTextW(hwnd, &mut title_buf);
        if read_len <= 0 {
            return BOOL(1);
        }
        let title = String::from_utf16_lossy(&title_buf[..read_len as usize]).trim().to_string();
        if title.is_empty() {
            return BOOL(1);
        }

        let Some(proc_name) = process_name_for_hwnd(hwnd) else {
            return BOOL(1);
        };

        let ctx = &mut *(lparam.0 as *mut EnumCtx);
        if ctx.self_name.as_deref() == Some(proc_name.as_str()) {
            return BOOL(1);
        }
        if ctx.seen.insert(proc_name.clone()) {
            ctx.items.push(RunningAppInfo {
                process_name: proc_name,
                title,
            });
        }
        BOOL(1)
    }

    let self_name = std::env::current_exe()
        .ok()
        .and_then(|p| p.file_name().and_then(|n| n.to_str()).map(str::to_string))
        .and_then(|n| normalize_process_name(&n));

    let mut ctx = EnumCtx {
        seen: HashSet::new(),
        items: Vec::new(),
        self_name,
    };

    unsafe {
        let _ = EnumWindows(Some(enum_proc), LPARAM(&mut ctx as *mut EnumCtx as isize));
    }

    ctx.items.sort_by(|a, b| a.process_name.cmp(&b.process_name));
    ctx.items
}

pub fn sync_startup_registry(enabled: bool, minimized: bool) -> Result<(), String> {
    let subkey = to_wide_null(r"Software\Microsoft\Windows\CurrentVersion\Run");
    let value_name = to_wide_null("ValorantFlickWheel");
    let legacy_value_name = to_wide_null("RadialWheel");

    unsafe {
        let mut hkey = HKEY::default();
        let status = RegOpenKeyExW(
            HKEY_CURRENT_USER,
            PCWSTR(subkey.as_ptr()),
            Some(0),
            KEY_SET_VALUE,
            &mut hkey,
        );
        if status.is_err() {
            return Err(format!("無法開啟開機啟動登錄機碼 ({status:?})"));
        }
        let _guard = HkeyGuard(hkey);

        let _ = RegDeleteValueW(hkey, PCWSTR(legacy_value_name.as_ptr()));

        if enabled {
            let exe = std::env::current_exe()
                .map_err(|e| format!("無法取得執行檔路徑: {e}"))?;
            let exe_str = exe.to_string_lossy();
            let cmd = if minimized {
                format!("\"{exe_str}\" --minimized")
            } else {
                format!("\"{exe_str}\"")
            };
            let wide = to_wide_null(&cmd);
            let bytes = std::slice::from_raw_parts(
                wide.as_ptr() as *const u8,
                wide.len() * std::mem::size_of::<u16>(),
            );
            let set_status = RegSetValueExW(
                hkey,
                PCWSTR(value_name.as_ptr()),
                Some(0),
                REG_SZ,
                Some(bytes),
            );
            if set_status.is_err() {
                return Err(format!("寫入開機啟動項目失敗 ({set_status:?})"));
            }
        } else {
            let del_status = RegDeleteValueW(hkey, PCWSTR(value_name.as_ptr()));
            if del_status.is_err() && del_status != ERROR_FILE_NOT_FOUND {
                return Err(format!("移除開機啟動項目失敗 ({del_status:?})"));
            }
        }
    }
    Ok(())
}

pub fn get_cursor_screen_pos() -> (i32, i32) {
    let mut pt = POINT::default();
    unsafe {
        let _ = windows::Win32::UI::WindowsAndMessaging::GetCursorPos(&mut pt);
    }
    (pt.x, pt.y)
}

#[allow(dead_code)]
fn _unused_markers(_: LPARAM, _: WPARAM) {}

#[cfg(test)]
mod tests {
    use super::{extract_file_icon_data_url, parse_hotkey_spec, parse_virtual_key, HotkeySpec};
    use windows::Win32::UI::Input::KeyboardAndMouse::{
        VK_CONTROL, VK_LWIN, VK_SHIFT, VK_SPACE,
    };

    #[test]
    fn parses_shortcut_tokens() {
        assert_eq!(parse_virtual_key("Win"), Some(VK_LWIN));
        assert_eq!(parse_virtual_key("Ctrl"), Some(VK_CONTROL));
        assert_eq!(parse_virtual_key("Shift"), Some(VK_SHIFT));
        assert_eq!(parse_virtual_key("S").map(|k| k.0), Some(b'S' as u16));
    }

    #[test]
    fn parses_hotkey_combo_spec() {
        assert_eq!(
            parse_hotkey_spec("Alt+Space"),
            Some(HotkeySpec {
                ctrl: false,
                shift: false,
                alt: true,
                win: false,
                vk: VK_SPACE.0 as u32,
            })
        );
        assert_eq!(
            parse_hotkey_spec("Ctrl+Shift+Q"),
            Some(HotkeySpec {
                ctrl: true,
                shift: true,
                alt: false,
                win: false,
                vk: b'Q' as u32,
            })
        );
        assert_eq!(parse_hotkey_spec("Ctrl+Alt"), None);
    }

    #[test]
    fn extracts_notepad_icon_as_png_data_url() {
        let notepad = r"C:\Windows\System32\notepad.exe";
        if std::path::Path::new(notepad).exists() {
            let res = extract_file_icon_data_url(notepad).expect("icon should extract");
            assert!(res.starts_with("data:image/png;base64,"));
        }
    }
}
