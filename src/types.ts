export type ThemeId =
  | "gta-gold"
  | "los-santos-cyan"
  | "cyber-violet"
  | "tactical-crimson";

export type SystemActionId =
  | "volume_up"
  | "volume_down"
  | "volume_mute"
  | "media_play_pause"
  | "media_prev"
  | "media_next"
  | "screenshot"
  | "task_manager"
  | "lock_screen";

export type ActionType =
  | "app"
  | "url"
  | "shortcut"
  | "system"
  | "command"
  | "text"
  | "none";

export type TextDeliveryMode = "unicode" | "paste";

export type TriggerKind =
  | "middle_double"
  | "middle_hold"
  | "xbutton1"
  | "xbutton2"
  | "hotkey"
  | "key_hold"
  | "disabled";

export interface TriggerBinding {
  kind: TriggerKind;
  hotkey: string;
}

export interface RunningAppInfo {
  processName: string;
  title: string;
}

export type IconKind = "lucide" | "image";

export interface SlotIcon {
  kind: IconKind;
  /** Lucide icon name (e.g. "Terminal") or data URL / asset URL for custom images */
  value: string;
}

export interface SlotAction {
  type: ActionType;
  target: string;
  args?: string;
  textMode?: TextDeliveryMode;
  pressEnter?: boolean;
}

export interface WheelSlot {
  id: string;
  label: string;
  subtitle: string;
  accentColor?: string;
  icon: SlotIcon;
  action: SlotAction;
}

export interface WheelConfig {
  slotsCount: 4 | 6 | 8 | 12;
  theme: ThemeId;
  wheelSize: number;
  deadzonePx: number;
  doubleClickMs: number;
  holdMs: number;
  soundEnabled: boolean;
  triggers: [TriggerBinding, TriggerBinding];
  excludedApps: string[];
  excludeFullscreen: boolean;
  launchOnStartup: boolean;
  startMinimized: boolean;
  language: string;
  slots: WheelSlot[];
}

export interface OverlayStatePayload {
  open: boolean;
  selectedIndex: number | null;
  cursorAngleDeg: number | null;
  selectionSource: "none" | "cursor" | "scroll";
  centerX: number;
  centerY: number;
}
