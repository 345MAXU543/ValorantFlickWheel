use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};
use tauri::Manager;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SlotIcon {
    pub kind: String,
    pub value: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SlotAction {
    #[serde(rename = "type")]
    pub action_type: String,
    pub target: String,
    #[serde(default)]
    pub args: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub text_mode: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub press_enter: Option<bool>,
}

impl SlotAction {
    fn simple(action_type: &str, target: &str) -> Self {
        Self {
            action_type: action_type.into(),
            target: target.into(),
            ..Default::default()
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct TriggerBinding {
    /// "middle_double" | "middle_hold" | "xbutton1" | "xbutton2" | "hotkey" | "key_hold" | "disabled"
    pub kind: String,
    #[serde(default)]
    pub hotkey: String,
}

pub fn default_triggers() -> [TriggerBinding; 2] {
    [
        TriggerBinding {
            kind: "middle_double".to_string(),
            hotkey: String::new(),
        },
        TriggerBinding {
            kind: "disabled".to_string(),
            hotkey: String::new(),
        },
    ]
}

fn default_hold_ms() -> u64 {
    220
}

fn default_start_minimized() -> bool {
    true
}

fn default_language() -> String {
    "zh-TW".to_string()
}

pub fn normalize_language(raw: &str) -> String {
    let cleaned = raw.trim().replace('_', "-");
    if cleaned.is_empty() {
        return default_language();
    }
    let lower = cleaned.to_ascii_lowercase();
    if lower == "zh" || lower == "zh-tw" || lower == "zh-hant" {
        return "zh-TW".to_string();
    }
    if lower == "en" || lower.starts_with("en-") {
        return "en".to_string();
    }
    cleaned
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WheelSlot {
    pub id: String,
    pub label: String,
    pub subtitle: String,
    #[serde(default)]
    pub accent_color: Option<String>,
    pub icon: SlotIcon,
    pub action: SlotAction,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WheelConfig {
    pub slots_count: usize,
    pub theme: String,
    pub wheel_size: f64,
    pub deadzone_px: f64,
    pub double_click_ms: u64,
    #[serde(default = "default_hold_ms")]
    pub hold_ms: u64,
    pub sound_enabled: bool,
    #[serde(default = "default_triggers")]
    pub triggers: [TriggerBinding; 2],
    #[serde(default)]
    pub excluded_apps: Vec<String>,
    #[serde(default)]
    pub exclude_fullscreen: bool,
    #[serde(default)]
    pub launch_on_startup: bool,
    #[serde(default = "default_start_minimized")]
    pub start_minimized: bool,
    #[serde(default = "default_language")]
    pub language: String,
    pub slots: Vec<WheelSlot>,
}

impl Default for WheelConfig {
    fn default() -> Self {
        Self {
            slots_count: 8,
            theme: "gta-gold".to_string(),
            wheel_size: 460.0,
            deadzone_px: 42.0,
            double_click_ms: 380,
            hold_ms: default_hold_ms(),
            sound_enabled: true,
            triggers: default_triggers(),
            excluded_apps: Vec::new(),
            exclude_fullscreen: false,
            launch_on_startup: false,
            start_minimized: true,
            language: default_language(),
            slots: default_slots(),
        }
    }
}

fn slot_preset(
    id: &str,
    label: &str,
    subtitle: &str,
    icon_name: &str,
    action_type: &str,
    target: &str,
) -> WheelSlot {
    WheelSlot {
        id: id.into(),
        label: label.into(),
        subtitle: subtitle.into(),
        accent_color: None,
        icon: SlotIcon {
            kind: "lucide".into(),
            value: icon_name.into(),
        },
        action: SlotAction::simple(action_type, target),
    }
}

pub fn default_slots() -> Vec<WheelSlot> {
    vec![
        slot_preset("slot-0", "記事本", "Notepad 快速筆記", "FileText", "app", "notepad.exe"),
        slot_preset("slot-1", "小算盤", "Windows 計算機", "Calculator", "app", "calc.exe"),
        slot_preset("slot-2", "瀏覽器", "開啟 Google 首頁", "Globe", "url", "https://www.google.com"),
        slot_preset("slot-3", "螢幕截圖", "Win + Shift + S", "Camera", "shortcut", "Win+Shift+S"),
        slot_preset("slot-4", "終端機", "PowerShell 視窗", "Terminal", "app", "powershell.exe"),
        slot_preset("slot-5", "檔案總管", "開啟本機資料夾", "FolderOpen", "app", "explorer.exe"),
        slot_preset("slot-6", "播放 / 暫停", "多媒體播放控制", "Play", "system", "media_play_pause"),
        slot_preset("slot-7", "靜音切換", "切換系統主音量", "VolumeX", "system", "volume_mute"),
        slot_preset("slot-8", "音量加大", "系統音量 +", "Volume2", "system", "volume_up"),
        slot_preset("slot-9", "下一首", "切換下一首曲目", "SkipForward", "system", "media_next"),
        slot_preset("slot-10", "工作管理員", "Ctrl + Shift + Esc", "Activity", "system", "task_manager"),
        slot_preset("slot-11", "鎖定螢幕", "Windows 安全鎖定", "Lock", "system", "lock_screen"),
    ]
}

fn config_file_path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_config_dir()
        .map_err(|e| format!("Failed to resolve app_config_dir: {e}"))?;
    fs::create_dir_all(&dir).map_err(|e| format!("Failed to create config dir: {e}"))?;
    Ok(dir.join("config.json"))
}

pub fn load_config(app: &tauri::AppHandle) -> WheelConfig {
    let Ok(path) = config_file_path(app) else {
        return WheelConfig::default();
    };
    if !path.exists() {
        // One-time migration from pre-rebrand RadialWheel config if present
        if let Some(legacy_path) = path
            .parent()
            .and_then(|d| d.parent())
            .map(|root| root.join("com.sideproject.radialwheel").join("config.json"))
        {
            if let Ok(raw) = fs::read_to_string(&legacy_path) {
                if let Ok(parsed) = serde_json::from_str::<WheelConfig>(&raw) {
                    let migrated = normalize_config(parsed);
                    let _ = save_config(app, &migrated);
                    return migrated;
                }
            }
        }
        let cfg = WheelConfig::default();
        let _ = save_config(app, &cfg);
        return cfg;
    }
    match fs::read_to_string(&path) {
        Ok(raw) => serde_json::from_str::<WheelConfig>(&raw)
            .map(normalize_config)
            .unwrap_or_default(),
        Err(_) => WheelConfig::default(),
    }
}

pub fn save_config(app: &tauri::AppHandle, cfg: &WheelConfig) -> Result<(), String> {
    let path = config_file_path(app)?;
    let normalized = normalize_config(cfg.clone());
    let json = serde_json::to_string_pretty(&normalized)
        .map_err(|e| format!("Failed to serialize config: {e}"))?;
    fs::write(&path, json).map_err(|e| format!("Failed to write config: {e}"))
}

pub fn normalize_process_name(raw: &str) -> Option<String> {
    let trimmed = raw.trim().trim_matches('"').trim();
    if trimmed.is_empty() {
        return None;
    }
    let name = Path::new(trimmed)
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or(trimmed)
        .trim()
        .to_ascii_lowercase();
    if name.is_empty() {
        None
    } else {
        Some(name)
    }
}

pub fn normalize_config(mut cfg: WheelConfig) -> WheelConfig {
    cfg.slots_count = match cfg.slots_count {
        4 | 6 | 8 | 12 => cfg.slots_count,
        _ => 8,
    };
    cfg.wheel_size = cfg.wheel_size.clamp(320.0, 620.0);
    cfg.deadzone_px = cfg.deadzone_px.clamp(22.0, 80.0);
    cfg.double_click_ms = cfg.double_click_ms.clamp(150, 800);
    cfg.hold_ms = cfg.hold_ms.clamp(120, 600);
    cfg.language = normalize_language(&cfg.language);

    for t in &mut cfg.triggers {
        t.kind = match t.kind.as_str() {
            "middle_double" | "middle_hold" | "xbutton1" | "xbutton2" | "hotkey" | "key_hold"
            | "disabled" => t.kind.clone(),
            _ => "disabled".to_string(),
        };
        t.hotkey = t.hotkey.trim().to_string();
    }

    let mut seen = HashSet::new();
    let mut clean_excluded = Vec::new();
    for raw in cfg.excluded_apps {
        if let Some(name) = normalize_process_name(&raw) {
            if seen.insert(name.clone()) {
                clean_excluded.push(name);
            }
        }
    }
    cfg.excluded_apps = clean_excluded;

    for slot in &mut cfg.slots {
        if slot.action.action_type == "text" {
            let mode = match slot.action.text_mode.as_deref() {
                Some("paste") => "paste",
                _ => "unicode",
            };
            slot.action.text_mode = Some(mode.to_string());
        }
    }

    let defaults = default_slots();
    while cfg.slots.len() < 12 {
        let idx = cfg.slots.len();
        cfg.slots.push(defaults[idx % defaults.len()].clone());
    }
    cfg
}

#[cfg(test)]
mod tests {
    use super::{normalize_config, normalize_process_name, TriggerBinding, WheelConfig};

    #[test]
    fn normalize_clamps_bounds_and_pads_slots() {
        let mut cfg = WheelConfig::default();
        cfg.slots_count = 7; // invalid
        cfg.wheel_size = 999.0;
        cfg.deadzone_px = 5.0;
        cfg.double_click_ms = 50;
        cfg.slots.truncate(3);

        let normalized = normalize_config(cfg);
        assert_eq!(normalized.slots_count, 8);
        assert_eq!(normalized.wheel_size, 620.0);
        assert_eq!(normalized.deadzone_px, 22.0);
        assert_eq!(normalized.double_click_ms, 150);
        assert_eq!(normalized.slots.len(), 12);
    }

    #[test]
    fn normalize_sanitizes_triggers_and_excluded_apps() {
        let mut cfg = WheelConfig::default();
        cfg.triggers = [
            TriggerBinding {
                kind: "invalid_kind".into(),
                hotkey: " Alt+Space ".into(),
            },
            TriggerBinding {
                kind: "xbutton2".into(),
                hotkey: String::new(),
            },
        ];
        cfg.excluded_apps = vec![
            r#""C:\Games\Valorant.EXE""#.into(),
            "valorant.exe".into(),
            "  blender.exe ".into(),
            "".into(),
        ];

        let normalized = normalize_config(cfg);
        assert_eq!(normalized.triggers[0].kind, "disabled");
        assert_eq!(normalized.triggers[0].hotkey, "Alt+Space");
        assert_eq!(normalized.triggers[1].kind, "xbutton2");
        assert_eq!(
            normalized.excluded_apps,
            vec!["valorant.exe".to_string(), "blender.exe".to_string()]
        );
        assert_eq!(
            normalize_process_name(r"C:\Program Files\App\Code.exe").as_deref(),
            Some("code.exe")
        );
    }

    #[test]
    fn deserializes_legacy_config_with_safe_defaults() {
        let legacy_json = r#"{
            "slotsCount": 4,
            "theme": "gta-gold",
            "wheelSize": 460.0,
            "deadzonePx": 42.0,
            "doubleClickMs": 380,
            "soundEnabled": true,
            "slots": []
        }"#;
        let parsed: WheelConfig = serde_json::from_str(legacy_json).expect("legacy json");
        let normalized = normalize_config(parsed);
        assert_eq!(normalized.triggers[0].kind, "middle_double");
        assert_eq!(normalized.triggers[1].kind, "disabled");
        assert_eq!(normalized.hold_ms, 220);
        assert!(!normalized.launch_on_startup);
        assert!(normalized.start_minimized);
        assert!(normalized.excluded_apps.is_empty());
        assert_eq!(normalized.slots.len(), 12);
    }

    #[test]
    fn normalize_accepts_hold_trigger_modes_and_clamps_hold_ms() {
        let mut cfg = WheelConfig::default();
        cfg.hold_ms = 50;
        cfg.triggers = [
            TriggerBinding {
                kind: "middle_hold".into(),
                hotkey: String::new(),
            },
            TriggerBinding {
                kind: "key_hold".into(),
                hotkey: " F8 ".into(),
            },
        ];
        let normalized = normalize_config(cfg);
        assert_eq!(normalized.hold_ms, 120);
        assert_eq!(normalized.triggers[0].kind, "middle_hold");
        assert_eq!(normalized.triggers[1].kind, "key_hold");
        assert_eq!(normalized.triggers[1].hotkey, "F8");
    }

    #[test]
    fn normalize_preserves_and_canonicalizes_languages() {
        let mut cfg = WheelConfig::default();
        cfg.language = "en-US".into();
        assert_eq!(normalize_config(cfg.clone()).language, "en");

        cfg.language = "zh_TW".into();
        assert_eq!(normalize_config(cfg.clone()).language, "zh-TW");

        // Custom/future BCP-47 locale tags remain intact
        cfg.language = "ja".into();
        assert_eq!(normalize_config(cfg.clone()).language, "ja");

        cfg.language = "   ".into();
        assert_eq!(normalize_config(cfg).language, "zh-TW");
    }
}
