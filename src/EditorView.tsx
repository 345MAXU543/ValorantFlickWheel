import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  ChevronDown,
  FileText,
  FolderOpen,
  Globe,
  ImagePlus,
  Keyboard,
  Minimize2,
  Palette,
  Power,
  Search,
  Settings2,
  Terminal,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import {
  CornerBrackets,
  ValorantBinaryToggle,
  ValorantSectionHeader,
  VernierTicks,
} from "./components/HudPrimitives";
import { FlickWheelSvg } from "./components/FlickWheelSvg";
import { TriggerExceptionsTab } from "./components/TriggerExceptionsTab";
import {
  I18nProvider,
  SUPPORTED_LOCALES,
  TranslationBundle,
  getTranslations,
  resolveLocale,
} from "./i18n";
import { ICON_KEYS, ICON_LIBRARY, SlotIconView } from "./icons";
import { THEMES } from "./themes";
import {
  ActionType,
  SystemActionId,
  TextDeliveryMode,
  ThemeId,
  WheelConfig,
  WheelSlot,
} from "./types";
import { keyboardEventToCombo } from "./utils/hotkey";

const SLOT_COUNTS: Array<4 | 6 | 8 | 12> = [4, 6, 8, 12];

const SYSTEM_ACTIONS: Array<{ id: SystemActionId; icon: string }> = [
  { id: "volume_up", icon: "Volume2" },
  { id: "volume_down", icon: "Volume2" },
  { id: "volume_mute", icon: "VolumeX" },
  { id: "media_play_pause", icon: "Play" },
  { id: "media_prev", icon: "SkipBack" },
  { id: "media_next", icon: "SkipForward" },
  { id: "screenshot", icon: "Camera" },
  { id: "task_manager", icon: "Activity" },
  { id: "lock_screen", icon: "Lock" },
];

const SHORTCUT_PRESETS = [
  "Win+Shift+S",
  "Ctrl+C",
  "Ctrl+V",
  "Alt+Tab",
  "Ctrl+Shift+Esc",
  "Win+D",
  "Ctrl+Shift+T",
  "Win+V",
];

const SLOT_ACCENT_SWATCHES: Array<{
  key: keyof TranslationBundle["accents"];
  value: string;
}> = [
  { key: "followTheme", value: "" },
  { key: "amber", value: "#E5A93C" },
  { key: "steelBlue", value: "#4FA8D5" },
  { key: "violet", value: "#9B85E8" },
  { key: "crimson", value: "#FF4655" },
  { key: "pineGreen", value: "#4CA884" },
  { key: "cream", value: "#ECE8E1" },
];

function filenameToLabel(path: string): string {
  const parts = path.split(/[\\/]/).filter(Boolean);
  const last = parts[parts.length - 1] || path;
  return last.replace(/\.(exe|lnk|url|bat|cmd)$/i, "");
}

function isDefaultSlotLabel(label: string): boolean {
  return !label.trim() || /^(格位|Slot)\s*\d+$/i.test(label.trim());
}

function directionHint(
  index: number,
  count: number,
  d: TranslationBundle["directions"]
): string {
  const deg = Math.round((index * 360) / count);
  if (deg === 0) return d.north;
  if (deg === 90) return d.east;
  if (deg === 180) return d.south;
  if (deg === 270) return d.west;
  if (deg > 0 && deg < 90) return d.ne;
  if (deg > 90 && deg < 180) return d.se;
  if (deg > 180 && deg < 270) return d.sw;
  return d.nw;
}

interface IconGridProps {
  keys: string[];
  labels: Record<string, string>;
  activeKey: string | null;
  onSelect: (key: string) => void;
}

const IconGrid: React.FC<IconGridProps> = React.memo(
  ({ keys, labels, activeKey, onSelect }) => (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fill, minmax(66px, 1fr))",
        gridAutoRows: "min-content",
        gap: 6,
        flex: 1,
        minHeight: 180,
        maxHeight: 260,
        overflowY: "auto",
        paddingRight: 4,
      }}
    >
      {keys.map((key) => {
        const meta = ICON_LIBRARY[key];
        const IconComp = meta.Icon;
        const label = labels[key] ?? meta.label;
        const active = activeKey === key;
        return (
          <button
            key={key}
            type="button"
            title={label}
            onClick={() => onSelect(key)}
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: 5,
              padding: "9px 4px",
              borderRadius: 0,
              cursor: "pointer",
              border: active
                ? "1px solid var(--val-crimson)"
                : "1px solid var(--val-border)",
              background: active
                ? "var(--val-crimson-soft)"
                : "var(--val-bg-control)",
              color: active ? "var(--val-cream)" : "var(--val-muted)",
            }}
          >
            <IconComp size={18} />
            <span
              style={{
                fontSize: 10.5,
                color: active ? "var(--val-cream)" : "var(--val-muted)",
                maxWidth: 58,
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {label}
            </span>
          </button>
        );
      })}
    </div>
  )
);

export const EditorView: React.FC = () => {
  const [config, setConfig] = useState<WheelConfig | null>(null);
  const [activePage, setActivePage] = useState<"wheel" | "triggers">("wheel");
  const [selectedIdx, setSelectedIdx] = useState<number>(0);
  const [showIconPicker, setShowIconPicker] = useState(false);
  const [iconTab, setIconTab] = useState<"lucide" | "custom">("lucide");
  const [iconSearch, setIconSearch] = useState("");
  const [saveBadge, setSaveBadge] = useState<"idle" | "saving" | "saved">("idle");
  const [recordingShortcut, setRecordingShortcut] = useState(false);
  const [dragHoverSlot, setDragHoverSlot] = useState<number | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [isPickingFile, setIsPickingFile] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showClosePrompt, setShowClosePrompt] = useState(false);
  const [showLangMenu, setShowLangMenu] = useState(false);

  const saveTimerRef = useRef<number | null>(null);
  const fileUploadInputRef = useRef<HTMLInputElement | null>(null);
  const langMenuRef = useRef<HTMLDivElement | null>(null);
  const configRef = useRef<WheelConfig | null>(null);
  const selectedIdxRef = useRef<number>(0);
  const dragHoverSlotRef = useRef<number | null>(null);
  const isDraggingFileRef = useRef<boolean>(false);
  const lastOverCheckRef = useRef<number>(0);

  const resolvedLocale = resolveLocale(config?.language);
  const t = useMemo(() => getTranslations(resolvedLocale), [resolvedLocale]);
  const zhLabels = useMemo(() => getTranslations("zh-TW").iconLabels, []);
  const enLabels = useMemo(() => getTranslations("en").iconLabels, []);

  useEffect(() => {
    if (!showLangMenu) return;
    const onPointerDown = (e: MouseEvent) => {
      if (langMenuRef.current && !langMenuRef.current.contains(e.target as Node)) {
        setShowLangMenu(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShowLangMenu(false);
    };
    window.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [showLangMenu]);

  useEffect(() => {
    let unlistenClose: (() => void) | null = null;
    let disposed = false;

    listen("editor:close-requested", () => {
      setShowClosePrompt(true);
    })
      .then((fn) => {
        if (disposed) fn();
        else unlistenClose = fn;
      })
      .catch(() => {});

    return () => {
      disposed = true;
      unlistenClose?.();
    };
  }, []);

  useEffect(() => {
    if (!showClosePrompt) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setShowClosePrompt(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [showClosePrompt]);

  useEffect(() => {
    configRef.current = config;
  }, [config]);

  useEffect(() => {
    selectedIdxRef.current = selectedIdx;
  }, [selectedIdx]);

  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (!cancelled) {
        setErrorMsg((prev) => prev ?? "__LOAD_TIMEOUT__");
      }
    }, 3500);

    invoke<WheelConfig>("get_config")
      .then((cfg) => {
        if (!cancelled) {
          window.clearTimeout(timer);
          setConfig(cfg);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          window.clearTimeout(timer);
          setErrorMsg(String(err));
        }
      });

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, []);

  const persistConfig = useCallback((nextCfg: WheelConfig) => {
    setConfig(nextCfg);
    setSaveBadge("saving");
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = window.setTimeout(() => {
      invoke<WheelConfig>("save_config", { config: nextCfg })
        .then(() => {
          setSaveBadge("saved");
          window.setTimeout(() => {
            setSaveBadge((cur) => (cur === "saved" ? "idle" : cur));
          }, 1400);
        })
        .catch((err) => {
          setErrorMsg(String(err));
          setSaveBadge("idle");
        });
    }, 150);
  }, []);

  const bindDroppedPathToSlot = useCallback(
    async (filePath: string, slotIndex: number) => {
      const current = configRef.current;
      if (!current) return;

      let iconDataUrl: string | null = null;
      try {
        iconDataUrl = await invoke<string>("extract_file_icon", { path: filePath });
      } catch {
        iconDataUrl = null;
      }

      const nextSlots = [...current.slots];
      const existing = nextSlots[slotIndex];
      if (!existing) return;

      const label = filenameToLabel(filePath);
      nextSlots[slotIndex] = {
        ...existing,
        label,
        subtitle: label,
        icon: iconDataUrl
          ? { kind: "image", value: iconDataUrl }
          : { kind: "lucide", value: "AppWindow" },
        action: {
          type: "app",
          target: filePath,
          args: "",
        },
      };

      setSelectedIdx(slotIndex);
      persistConfig({ ...current, slots: nextSlots });
    },
    [persistConfig]
  );

  useEffect(() => {
    const win = getCurrentWindow();
    const unlistenPromise = win.onDragDropEvent((event) => {
      const payload = event.payload;
      if (payload.type === "enter" || payload.type === "over") {
        if (!isDraggingFileRef.current) {
          isDraggingFileRef.current = true;
          setIsDraggingFile(true);
        }
        const now = performance.now();
        if (payload.type === "over" && now - lastOverCheckRef.current < 32) {
          return;
        }
        lastOverCheckRef.current = now;
        const pos = payload.position;
        if (pos) {
          const dpr = window.devicePixelRatio || 1;
          const el = document.elementFromPoint(pos.x / dpr, pos.y / dpr);
          const sliceEl = el?.closest("[data-slot-index]") as HTMLElement | null;
          const nextIdx =
            sliceEl && sliceEl.dataset.slotIndex !== undefined
              ? Number(sliceEl.dataset.slotIndex)
              : null;
          if (nextIdx !== dragHoverSlotRef.current) {
            dragHoverSlotRef.current = nextIdx;
            setDragHoverSlot(nextIdx);
          }
        }
      } else if (payload.type === "leave") {
        isDraggingFileRef.current = false;
        setIsDraggingFile(false);
        dragHoverSlotRef.current = null;
        setDragHoverSlot(null);
      } else if (payload.type === "drop") {
        isDraggingFileRef.current = false;
        setIsDraggingFile(false);
        const targetIdx = dragHoverSlotRef.current ?? selectedIdxRef.current;
        dragHoverSlotRef.current = null;
        setDragHoverSlot(null);
        const firstPath = payload.paths?.[0];
        if (firstPath) {
          bindDroppedPathToSlot(firstPath, targetIdx);
        }
      }
    });

    return () => {
      unlistenPromise.then((fn) => fn());
    };
  }, [bindDroppedPathToSlot]);

  useEffect(() => {
    void invoke("set_hotkey_recording", { recording: recordingShortcut }).catch(() => {});
    if (!recordingShortcut) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();

      const result = keyboardEventToCombo(e);
      if (result === null) return;
      if (result === "cancel") {
        setRecordingShortcut(false);
        return;
      }

      setRecordingShortcut(false);
      if (configRef.current) {
        const idx = selectedIdxRef.current;
        const nextSlots = [...configRef.current.slots];
        nextSlots[idx] = {
          ...nextSlots[idx],
          action: { ...nextSlots[idx].action, type: "shortcut", target: result },
        };
        persistConfig({ ...configRef.current, slots: nextSlots });
      }
    };

    window.addEventListener("keydown", handleKeyDown, true);
    return () => {
      window.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [recordingShortcut, persistConfig]);

  const filteredIcons = useMemo(() => {
    const q = iconSearch.trim().toLowerCase();
    if (!q) return ICON_KEYS;
    return ICON_KEYS.filter((key) => {
      const meta = ICON_LIBRARY[key];
      const curLabel = t.iconLabels[key] ?? meta.label;
      const zhLabel = zhLabels[key] ?? "";
      const enLabel = enLabels[key] ?? "";
      return (
        key.toLowerCase().includes(q) ||
        meta.label.toLowerCase().includes(q) ||
        curLabel.toLowerCase().includes(q) ||
        zhLabel.toLowerCase().includes(q) ||
        enLabel.toLowerCase().includes(q)
      );
    });
  }, [iconSearch, t, zhLabels, enLabels]);

  const handleSelectWheelSlot = useCallback((idx: number) => {
    setSelectedIdx(idx);
  }, []);

  const handleSwapWheelSlots = useCallback(
    (fromIdx: number, toIdx: number) => {
      const current = configRef.current;
      if (!current) return;
      if (
        fromIdx === toIdx ||
        fromIdx < 0 ||
        toIdx < 0 ||
        fromIdx >= current.slotsCount ||
        toIdx >= current.slotsCount
      ) {
        return;
      }
      const nextSlots = [...current.slots];
      const temp = nextSlots[fromIdx];
      nextSlots[fromIdx] = nextSlots[toIdx];
      nextSlots[toIdx] = temp;
      setSelectedIdx(toIdx);
      persistConfig({ ...current, slots: nextSlots });
    },
    [persistConfig]
  );

  const handleSelectIconKey = useCallback(
    (key: string) => {
      const current = configRef.current;
      if (!current) return;
      const idx =
        selectedIdxRef.current < current.slotsCount ? selectedIdxRef.current : 0;
      const nextSlots = [...current.slots];
      nextSlots[idx] = {
        ...nextSlots[idx],
        icon: { kind: "lucide", value: key },
      };
      persistConfig({ ...current, slots: nextSlots });
      setShowIconPicker(false);
    },
    [persistConfig]
  );

  if (!config) {
    return (
      <div
        style={{
          height: "100vh",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 12,
          padding: 24,
          textAlign: "center",
          color: "var(--val-cream)",
          background: "var(--val-bg-base)",
          fontSize: 13,
        }}
      >
        <div className="val-kicker" style={{ color: "var(--val-crimson)" }}>
          INITIALIZING SETTINGS
        </div>
        <div>{t.header.loadingText}</div>
        {errorMsg && (
          <>
            <div
              style={{
                maxWidth: 480,
                padding: "10px 14px",
                background: "var(--val-crimson-soft)",
                border: "1px solid var(--val-crimson)",
                color: "var(--val-cream)",
                fontSize: 12,
                wordBreak: "break-word",
              }}
            >
              {errorMsg === "__LOAD_TIMEOUT__" ? t.header.loadingTimeout : errorMsg}
            </div>
            <button
              className="val-btn val-btn-crimson"
              onClick={() => {
                setErrorMsg(null);
                invoke<WheelConfig>("get_config")
                  .then((cfg) => setConfig(cfg))
                  .catch((err) => setErrorMsg(String(err)));
              }}
            >
              {t.header.retry}
            </button>
          </>
        )}
      </div>
    );
  }

  const wheelTheme = THEMES[config.theme] ?? THEMES["gta-gold"];
  const safeSelectedIdx = selectedIdx < config.slotsCount ? selectedIdx : 0;
  const activeSlot = config.slots[safeSelectedIdx];

  const updateSlot = (patch: Partial<WheelSlot>) => {
    const nextSlots = [...config.slots];
    nextSlots[safeSelectedIdx] = { ...activeSlot, ...patch };
    persistConfig({ ...config, slots: nextSlots });
  };

  const handleBrowseAppFile = async () => {
    if (isPickingFile) return;
    setIsPickingFile(true);
    try {
      const path = await invoke<string | null>("pick_target_file");
      if (!path) return;
      let iconVal = activeSlot.icon;
      try {
        const dataUrl = await invoke<string>("extract_file_icon", { path });
        iconVal = { kind: "image", value: dataUrl };
      } catch {
        // Keep current icon if exe icon extraction fails
      }
      const nextLabel = isDefaultSlotLabel(activeSlot.label)
        ? filenameToLabel(path)
        : activeSlot.label;
      updateSlot({
        label: nextLabel,
        icon: iconVal,
        action: { ...activeSlot.action, type: "app", target: path },
      });
    } catch (err) {
      setErrorMsg(String(err));
    } finally {
      setIsPickingFile(false);
    }
  };

  const handleBrowseFolder = async () => {
    if (isPickingFile) return;
    setIsPickingFile(true);
    try {
      const path = await invoke<string | null>("pick_target_folder");
      if (!path) return;
      const nextLabel = isDefaultSlotLabel(activeSlot.label)
        ? filenameToLabel(path)
        : activeSlot.label;
      updateSlot({
        label: nextLabel,
        icon: { kind: "lucide", value: "FolderOpen" },
        action: { ...activeSlot.action, type: "app", target: path },
      });
    } catch (err) {
      setErrorMsg(String(err));
    } finally {
      setIsPickingFile(false);
    }
  };

  const handleExtractExeIconOnly = async () => {
    if (isPickingFile) return;
    setIsPickingFile(true);
    try {
      const path = await invoke<string | null>("pick_target_file");
      if (!path) return;
      const dataUrl = await invoke<string>("extract_file_icon", { path });
      updateSlot({ icon: { kind: "image", value: dataUrl } });
      setShowIconPicker(false);
    } catch (err) {
      setErrorMsg(String(err));
    } finally {
      setIsPickingFile(false);
    }
  };

  const handleUploadCustomImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        updateSlot({ icon: { kind: "image", value: reader.result } });
        setShowIconPicker(false);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const activeIconLabel =
    activeSlot.icon.kind === "lucide"
      ? t.iconLabels[activeSlot.icon.value] ??
        ICON_LIBRARY[activeSlot.icon.value]?.label ??
        activeSlot.icon.value
      : t.editor.customImageLabel;

  const currentLocaleDesc =
    SUPPORTED_LOCALES.find((loc) => loc.id === resolvedLocale) ?? SUPPORTED_LOCALES[0];

  return (
    <I18nProvider locale={resolvedLocale}>
      <div
        style={{
          height: "100vh",
          display: "flex",
        flexDirection: "column",
        background: "var(--val-bg-base)",
        color: "var(--val-cream)",
        overflow: "hidden",
      }}
    >
      {/* Signature Valorant Settings Header Bar */}
      <header
        style={{
          height: 54,
          padding: "0 22px",
          background: "var(--val-bg-base)",
          borderBottom: "1px solid var(--val-border)",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexShrink: 0,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", height: "100%", gap: 22 }}>
          {/* Valorant Title Block */}
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span
              style={{
                width: 9,
                height: 9,
                background: "var(--val-crimson)",
                transform: "rotate(45deg)",
                flexShrink: 0,
              }}
            />
            <h1
              style={{
                margin: 0,
                fontFamily: "var(--font-display)",
                fontSize: 18,
                fontWeight: 700,
                letterSpacing: "0.14em",
                color: "var(--val-cream)",
              }}
            >
              {t.header.title}
            </h1>
            <span className="val-kicker" style={{ color: "var(--val-dim)" }}>
              // VALORANTFLICKWHEEL
            </span>
          </div>

          {/* Horizontal Top Underline Tabs */}
          <nav
            role="tablist"
            aria-label={t.header.title}
            style={{ display: "flex", height: "100%", alignItems: "stretch" }}
          >
            {(
              [
                { id: "wheel", label: t.header.tabWheel },
                { id: "triggers", label: t.header.tabTriggers },
              ] as const
            ).map(({ id, label }) => {
              const active = activePage === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  className={`val-top-tab ${active ? "is-active" : ""}`}
                  onClick={() => {
                    if (id === "triggers") setRecordingShortcut(false);
                    setActivePage(id);
                  }}
                >
                  {active && (
                    <span
                      style={{
                        width: 5,
                        height: 5,
                        background: "var(--val-crimson)",
                        transform: "rotate(45deg)",
                      }}
                    />
                  )}
                  {label}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Right Telemetry: Extensible Language Switcher & Save Status */}
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <div ref={langMenuRef} style={{ position: "relative" }}>
            <button
              type="button"
              data-testid="language-switcher-btn"
              className="val-btn"
              aria-label={t.header.languageLabel}
              aria-haspopup="listbox"
              aria-expanded={showLangMenu}
              onClick={() => setShowLangMenu((v) => !v)}
              style={{
                padding: "4px 10px",
                fontSize: 11.5,
                gap: 6,
                borderColor: showLangMenu ? "var(--val-crimson)" : "var(--val-border)",
              }}
            >
              <Globe size={13} color="var(--val-crimson)" />
              <span>{currentLocaleDesc.nativeLabel}</span>
              <ChevronDown
                size={12}
                color="var(--val-muted)"
                style={{
                  transform: showLangMenu ? "rotate(180deg)" : "none",
                  transition: "transform 140ms ease",
                }}
              />
            </button>

            {showLangMenu && (
              <div
                role="listbox"
                aria-label={t.header.languageLabel}
                style={{
                  position: "absolute",
                  right: 0,
                  top: "calc(100% + 6px)",
                  zIndex: 40,
                  minWidth: 168,
                  background: "var(--val-bg-surface)",
                  border: "1px solid var(--val-border-strong)",
                  borderTop: "2px solid var(--val-crimson)",
                  boxShadow: "0 14px 32px rgba(0, 0, 0, 0.65)",
                  display: "flex",
                  flexDirection: "column",
                }}
              >
                {SUPPORTED_LOCALES.map((loc) => {
                  const selected = loc.id === resolvedLocale;
                  return (
                    <button
                      key={loc.id}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      data-locale={loc.id}
                      onClick={() => {
                        setShowLangMenu(false);
                        if (loc.id !== config.language) {
                          persistConfig({ ...config, language: loc.id });
                        }
                      }}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 12,
                        padding: "8px 12px",
                        border: "none",
                        borderLeft: selected
                          ? "2px solid var(--val-crimson)"
                          : "2px solid transparent",
                        borderBottom: "1px solid rgba(236, 232, 225, 0.06)",
                        background: selected ? "var(--val-crimson-soft)" : "transparent",
                        color: selected ? "var(--val-cream)" : "var(--val-muted)",
                        fontSize: 12,
                        fontWeight: selected ? 700 : 500,
                        cursor: "pointer",
                        textAlign: "left",
                      }}
                    >
                      <span>{loc.nativeLabel}</span>
                      <span
                        className="val-mono"
                        style={{
                          fontSize: 10.5,
                          color: selected ? "var(--val-crimson)" : "var(--val-dim)",
                        }}
                      >
                        {loc.badge}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div
            className="val-mono"
            style={{
              minWidth: 64,
              textAlign: "right",
              fontSize: 11,
              fontWeight: 700,
              letterSpacing: "0.08em",
              color: saveBadge === "saved" ? "var(--val-crimson)" : "var(--val-dim)",
            }}
          >
            {saveBadge === "saving"
              ? t.header.saving
              : saveBadge === "saved"
              ? t.header.saved
              : t.header.ready}
          </div>
        </div>
      </header>

      {errorMsg && (
        <div
          style={{
            background: "var(--val-crimson-soft)",
            borderBottom: "1px solid var(--val-crimson)",
            padding: "7px 22px",
            fontSize: 12,
            color: "var(--val-cream)",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexShrink: 0,
          }}
        >
          <span>{errorMsg === "__LOAD_TIMEOUT__" ? t.header.loadingTimeout : errorMsg}</span>
          <button
            className="val-btn"
            style={{ padding: "2px 9px", fontSize: 11 }}
            onClick={() => setErrorMsg(null)}
          >
            {t.header.closeHintBtn}
          </button>
        </div>
      )}

      {/* Active Page Body */}
      {activePage === "triggers" ? (
        <div style={{ flex: 1, minHeight: 0 }}>
          <TriggerExceptionsTab config={config} onUpdateConfig={persistConfig} />
        </div>
      ) : (
        <main
          style={{
            flex: 1,
            minHeight: 0,
            display: "grid",
            gridTemplateColumns: "minmax(440px, 47%) 1fr",
          }}
        >
          {/* Left Pane: Valorant Crosshair-Style Wheel Preview & Global Options */}
          <section
            style={{
              borderRight: "1px solid var(--val-border)",
              display: "flex",
              flexDirection: "column",
              minHeight: 0,
              background: "var(--val-bg-base)",
            }}
          >
            {/* Preview Canvas */}
            <div
              className="val-range-canvas"
              style={{
                flex: 1,
                minHeight: 330,
                position: "relative",
                display: "flex",
                flexDirection: "column",
                borderBottom: "1px solid var(--val-border)",
              }}
            >
              {isDraggingFile && (
                <div
                  style={{
                    position: "absolute",
                    inset: 14,
                    border: "1.5px dashed var(--val-crimson)",
                    background: "rgba(11, 18, 25, 0.86)",
                    zIndex: 25,
                    pointerEvents: "none",
                    display: "flex",
                    alignItems: "flex-end",
                    justifyContent: "center",
                    paddingBottom: 24,
                  }}
                >
                  <div
                    style={{
                      background: "var(--val-bg-surface)",
                      border: "1px solid var(--val-crimson)",
                      padding: "8px 18px",
                      fontSize: 12.5,
                      fontWeight: 700,
                      color: "var(--val-cream)",
                    }}
                  >
                    {t.wheel.dropToBind((dragHoverSlot ?? safeSelectedIdx) + 1)}
                  </div>
                </div>
              )}

              {/* Preview HUD Overlay Header */}
              <div
                style={{
                  padding: "12px 20px 0",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                }}
              >
                <div>
                  <div className="val-kicker" style={{ color: "var(--val-crimson)" }}>
                    {t.wheel.sectorsLabel(config.slotsCount)}
                  </div>
                  <div style={{ fontSize: 11.5, color: "var(--val-muted)", marginTop: 2 }}>
                    {t.wheel.previewHint}
                  </div>
                </div>

                <div
                  className="val-mono"
                  style={{
                    padding: "4px 10px",
                    background: "rgba(15, 25, 35, 0.82)",
                    border: "1px solid var(--val-border)",
                    fontSize: 11,
                    fontWeight: 700,
                    color: "var(--val-cream)",
                  }}
                >
                  #{String(safeSelectedIdx + 1).padStart(2, "0")} ·{" "}
                  {directionHint(safeSelectedIdx, config.slotsCount, t.directions)}
                </div>
              </div>

              {/* Centered Live Wheel inside Targeting Frame */}
              <div
                style={{
                  flex: 1,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  padding: "4px 16px 12px",
                }}
              >
                <div style={{ position: "relative", padding: 10 }}>
                  <CornerBrackets color="rgba(236, 232, 225, 0.25)" size={14} inset={2} />
                  <FlickWheelSvg
                    slots={config.slots}
                    slotsCount={config.slotsCount}
                    selectedIndex={dragHoverSlot ?? safeSelectedIdx}
                    themeId={config.theme}
                    sizePx={392}
                    interactive={true}
                    showControlHints={false}
                    onSelectSlot={handleSelectWheelSlot}
                    onSwapSlots={handleSwapWheelSlots}
                  />
                </div>
              </div>
            </div>

            {/* Global Wheel Properties Ledger Rows */}
            <div style={{ flexShrink: 0 }}>
              <div className="val-row" style={{ padding: "9px 18px" }}>
                <span style={{ fontSize: 12.5, fontWeight: 700, color: "var(--val-cream)" }}>
                  {t.wheel.countAndThemeRow}
                </span>
                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <div style={{ display: "flex", gap: 3 }}>
                    {SLOT_COUNTS.map((cnt) => (
                      <button
                        key={cnt}
                        type="button"
                        className={`val-mode-btn val-mono ${
                          config.slotsCount === cnt ? "is-active" : ""
                        }`}
                        style={{ padding: "4px 9px" }}
                        onClick={() => {
                          if (selectedIdx >= cnt) setSelectedIdx(0);
                          persistConfig({ ...config, slotsCount: cnt });
                        }}
                      >
                        {String(cnt).padStart(2, "0")}
                      </button>
                    ))}
                  </div>

                  <div style={{ width: 1, height: 18, background: "var(--val-border)" }} />

                  <div style={{ display: "flex", gap: 6 }}>
                    {(Object.keys(THEMES) as ThemeId[]).map((tid) => {
                      const theme = THEMES[tid];
                      const themeLabel = t.themes[tid] ?? theme.name;
                      const active = config.theme === tid;
                      return (
                        <button
                          key={tid}
                          type="button"
                          title={themeLabel}
                          aria-label={themeLabel}
                          onClick={() => persistConfig({ ...config, theme: tid })}
                          style={{
                            width: 18,
                            height: 18,
                            cursor: "pointer",
                            background: theme.accent,
                            border: active
                              ? "2px solid var(--val-cream)"
                              : "1px solid rgba(236, 232, 225, 0.25)",
                          }}
                        />
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="val-row" style={{ padding: "9px 18px" }}>
                <span style={{ fontSize: 12.5, fontWeight: 700, color: "var(--val-cream)" }}>
                  {t.wheel.soundRow}
                </span>
                <ValorantBinaryToggle
                  checked={config.soundEnabled}
                  ariaLabel={t.wheel.soundRow}
                  onToggle={() =>
                    persistConfig({ ...config, soundEnabled: !config.soundEnabled })
                  }
                />
              </div>

              <div className="val-row" style={{ padding: "9px 18px", borderBottom: "none" }}>
                <span style={{ fontSize: 12.5, fontWeight: 700, color: "var(--val-cream)", minWidth: 100 }}>
                  {t.wheel.sizeRow}
                </span>
                <div style={{ flex: 1, maxWidth: 320, display: "flex", flexDirection: "column", gap: 3 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span className="val-num-box" style={{ minWidth: 64 }}>
                      {config.wheelSize} px
                    </span>
                    <input
                      className="val-range"
                      type="range"
                      min={360}
                      max={560}
                      step={10}
                      value={config.wheelSize}
                      onChange={(e) =>
                        persistConfig({ ...config, wheelSize: Number(e.target.value) })
                      }
                    />
                  </div>
                  <VernierTicks marks={["360 px", "410 px", "460 px", "510 px", "560 px"]} />
                </div>
              </div>
            </div>
          </section>

          {/* Right Pane: Sector Settings Ledger */}
          <section
            style={{
              background: "var(--val-bg-surface)",
              overflowY: "auto",
              minHeight: 0,
              display: "flex",
              flexDirection: "column",
            }}
          >
            {/* Selected Sector Banner */}
            <div
              style={{
                padding: "16px 24px",
                borderBottom: "1px solid var(--val-border)",
                background: "rgba(15, 25, 35, 0.55)",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 12,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 14, minWidth: 0 }}>
                <button
                  type="button"
                  onClick={() => setShowIconPicker((v) => !v)}
                  title={t.editor.changeIconTitle}
                  aria-label={t.editor.changeIconAria}
                  style={{
                    position: "relative",
                    width: 54,
                    height: 54,
                    flexShrink: 0,
                    background: "var(--val-bg-deep)",
                    border: showIconPicker
                      ? "1px solid var(--val-crimson)"
                      : "1px solid var(--val-border-strong)",
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <CornerBrackets
                    color={showIconPicker ? "#FF4655" : "rgba(236, 232, 225, 0.35)"}
                    size={6}
                    inset={2}
                  />
                  <SlotIconView
                    icon={activeSlot.icon}
                    size={26}
                    color={activeSlot.accentColor || wheelTheme.accent}
                  />
                </button>

                <div style={{ minWidth: 0 }}>
                  <div className="val-kicker" style={{ color: "var(--val-crimson)" }}>
                    SECTOR {String(safeSelectedIdx + 1).padStart(2, "0")} //{" "}
                    {directionHint(safeSelectedIdx, config.slotsCount, t.directions)}
                  </div>
                  <div
                    style={{
                      fontSize: 16,
                      fontWeight: 700,
                      marginTop: 2,
                      color: "var(--val-cream)",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {activeSlot.label || t.wheel.slotNumbered(safeSelectedIdx + 1)}
                  </div>
                  <div
                    style={{
                      fontSize: 12,
                      color: "var(--val-muted)",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {activeSlot.action.type === "none"
                      ? t.wheel.unassigned
                      : activeSlot.action.target || activeSlot.label}
                  </div>
                </div>
              </div>

              <div style={{ display: "flex", gap: 8, flexShrink: 0 }}>
                <button
                  type="button"
                  className={showIconPicker ? "val-btn val-btn-crimson" : "val-btn"}
                  onClick={() => setShowIconPicker((v) => !v)}
                >
                  <Palette size={13} />{" "}
                  {showIconPicker ? t.editor.iconDrawerDone : t.editor.iconDrawerOpen}
                </button>

                <button
                  type="button"
                  className="val-btn"
                  onClick={() =>
                    updateSlot({
                      label: t.wheel.slotNumbered(safeSelectedIdx + 1),
                      subtitle: "",
                      accentColor: undefined,
                      icon: { kind: "lucide", value: "Zap" },
                      action: { type: "none", target: "", args: "" },
                    })
                  }
                >
                  <Trash2 size={13} /> {t.editor.clearSlot}
                </button>
              </div>
            </div>

            {/* On-Demand Icon Picker Drawer */}
            {showIconPicker && (
              <div
                style={{
                  background: "var(--val-bg-deep)",
                  borderBottom: "2px solid var(--val-crimson)",
                  padding: "14px 24px 16px",
                  display: "flex",
                  flexDirection: "column",
                  gap: 12,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 10,
                  }}
                >
                  <div className="val-subtab-strip" style={{ borderBottom: "none" }}>
                    <button
                      type="button"
                      className={`val-subtab ${iconTab === "lucide" ? "is-active" : ""}`}
                      onClick={() => setIconTab("lucide")}
                    >
                      {t.editor.iconTabLibrary}
                    </button>
                    <button
                      type="button"
                      className={`val-subtab ${iconTab === "custom" ? "is-active" : ""}`}
                      onClick={() => setIconTab("custom")}
                    >
                      {t.editor.iconTabCustom}
                    </button>
                  </div>

                  <button
                    type="button"
                    className="val-btn"
                    style={{ padding: "4px 10px", fontSize: 11.5 }}
                    onClick={() => setShowIconPicker(false)}
                  >
                    <X size={13} /> {t.editor.collapse}
                  </button>
                </div>

                {iconTab === "lucide" ? (
                  <>
                    <div style={{ position: "relative" }}>
                      <Search
                        size={14}
                        color="var(--val-muted)"
                        style={{ position: "absolute", left: 10, top: 10 }}
                      />
                      <input
                        className="val-input"
                        style={{ paddingLeft: 32 }}
                        value={iconSearch}
                        placeholder={t.editor.searchIconPlaceholder}
                        onChange={(e) => setIconSearch(e.target.value)}
                      />
                    </div>

                    <IconGrid
                      keys={filteredIcons}
                      labels={t.iconLabels}
                      activeKey={
                        activeSlot.icon.kind === "lucide" ? activeSlot.icon.value : null
                      }
                      onSelect={handleSelectIconKey}
                    />
                  </>
                ) : (
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap", padding: "6px 0" }}>
                    <input
                      ref={fileUploadInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/svg+xml,image/webp,image/gif"
                      style={{ display: "none" }}
                      onChange={handleUploadCustomImage}
                    />
                    <button
                      type="button"
                      className="val-btn"
                      onClick={() => fileUploadInputRef.current?.click()}
                    >
                      <Upload size={14} /> {t.editor.uploadImage}
                    </button>
                    <button
                      type="button"
                      className="val-btn"
                      disabled={isPickingFile}
                      onClick={handleExtractExeIconOnly}
                    >
                      <ImagePlus size={14} /> {t.editor.extractExeIcon}
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Ledger Body */}
            <div style={{ padding: "18px 24px", display: "flex", flexDirection: "column", gap: 20, flex: 1 }}>
              {/* Identity Rows */}
              <div>
                <ValorantSectionHeader title={t.editor.sectionIdentity} tag="IDENTITY" />

                <div className="val-row">
                  <span style={{ fontSize: 12.5, fontWeight: 700, minWidth: 110 }}>
                    {t.editor.labelInput}
                  </span>
                  <div style={{ flex: 1, maxWidth: 320 }}>
                    <input
                      className="val-input"
                      value={activeSlot.label}
                      placeholder={t.editor.labelPlaceholder}
                      onChange={(e) => updateSlot({ label: e.target.value })}
                    />
                  </div>
                </div>

                <div className="val-row">
                  <span style={{ fontSize: 12.5, fontWeight: 700, minWidth: 110 }}>
                    {t.editor.subtitleInput}
                  </span>
                  <div style={{ flex: 1, maxWidth: 320 }}>
                    <input
                      className="val-input"
                      value={activeSlot.subtitle}
                      placeholder={t.editor.subtitlePlaceholder}
                      onChange={(e) => updateSlot({ subtitle: e.target.value })}
                    />
                  </div>
                </div>

                <div className="val-row">
                  <div>
                    <div style={{ fontSize: 12.5, fontWeight: 700 }}>
                      {t.editor.accentAndIconTitle}
                    </div>
                    <div style={{ fontSize: 11, color: "var(--val-muted)", marginTop: 1 }}>
                      {t.editor.currentIcon(activeIconLabel)}
                    </div>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    {SLOT_ACCENT_SWATCHES.map((sw) => {
                      const swLabel = t.accents[sw.key];
                      const selected = (activeSlot.accentColor || "") === sw.value;
                      return (
                        <button
                          key={sw.key}
                          type="button"
                          title={swLabel}
                          aria-label={swLabel}
                          onClick={() => updateSlot({ accentColor: sw.value || undefined })}
                          style={{
                            width: 18,
                            height: 18,
                            cursor: "pointer",
                            background: sw.value || wheelTheme.accent,
                            opacity: sw.value ? 1 : 0.42,
                            border: selected
                              ? "2px solid var(--val-cream)"
                              : "1px solid rgba(236, 232, 225, 0.25)",
                          }}
                        />
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Action Payload */}
              <div style={{ display: "flex", flexDirection: "column", gap: 12, flex: 1 }}>
                <div>
                  <ValorantSectionHeader title={t.editor.sectionAction} tag="ACTION PAYLOAD" />

                  <div className="val-subtab-strip" style={{ flexWrap: "nowrap" }}>
                    {(
                      [
                        { id: "app", Icon: FolderOpen },
                        { id: "url", Icon: Globe },
                        { id: "shortcut", Icon: Keyboard },
                        { id: "system", Icon: Settings2 },
                        { id: "command", Icon: Terminal },
                        { id: "text", Icon: FileText },
                      ] as Array<{ id: Exclude<ActionType, "none">; Icon: React.ElementType }>
                    ).map((tab) => {
                      const active = activeSlot.action.type === tab.id;
                      const IconComp = tab.Icon;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          className={`val-subtab ${active ? "is-active" : ""}`}
                          onClick={() =>
                            updateSlot({
                              action: { ...activeSlot.action, type: tab.id },
                            })
                          }
                        >
                          <IconComp size={13} color={active ? "var(--val-crimson)" : "currentColor"} />
                          {t.actions[tab.id]}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {activeSlot.action.type === "app" && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                    <div style={{ display: "flex", gap: 8 }}>
                      <input
                        className="val-input"
                        value={activeSlot.action.target}
                        placeholder={t.editor.appPathPlaceholder}
                        onChange={(e) =>
                          updateSlot({
                            action: { ...activeSlot.action, target: e.target.value },
                          })
                        }
                      />
                      <button
                        type="button"
                        className="val-btn"
                        style={{ whiteSpace: "nowrap" }}
                        disabled={isPickingFile}
                        onClick={handleBrowseAppFile}
                      >
                        {t.editor.browseFile}
                      </button>
                      <button
                        type="button"
                        className="val-btn"
                        style={{ whiteSpace: "nowrap" }}
                        disabled={isPickingFile}
                        onClick={handleBrowseFolder}
                      >
                        {t.editor.browseFolder}
                      </button>
                    </div>
                    <input
                      className="val-input val-mono"
                      value={activeSlot.action.args || ""}
                      placeholder={t.editor.appArgsPlaceholder}
                      onChange={(e) =>
                        updateSlot({
                          action: { ...activeSlot.action, args: e.target.value },
                        })
                      }
                    />
                  </div>
                )}

                {activeSlot.action.type === "url" && (
                  <input
                    className="val-input val-mono"
                    value={activeSlot.action.target}
                    placeholder={t.editor.urlPlaceholder}
                    onChange={(e) =>
                      updateSlot({
                        action: { ...activeSlot.action, target: e.target.value },
                      })
                    }
                  />
                )}

                {activeSlot.action.type === "shortcut" && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                    <div style={{ display: "flex", gap: 8 }}>
                      <input
                        className="val-input val-mono"
                        value={activeSlot.action.target}
                        placeholder={t.editor.shortcutPlaceholder}
                        onChange={(e) =>
                          updateSlot({
                            action: { ...activeSlot.action, target: e.target.value },
                          })
                        }
                      />
                      <button
                        type="button"
                        className={recordingShortcut ? "val-btn val-btn-crimson" : "val-btn"}
                        style={{ whiteSpace: "nowrap" }}
                        onClick={() => setRecordingShortcut((r) => !r)}
                      >
                        <Keyboard size={13} />
                        {recordingShortcut ? t.editor.recordingKeys : t.editor.recordShortcut}
                      </button>
                    </div>

                    <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                      <span className="val-kicker">{t.editor.modifiersLabel}</span>
                      {(["Win", "Ctrl", "Shift", "Alt"] as const).map((mod) => {
                        const tokens = activeSlot.action.target
                          .split("+")
                          .map((tok) => tok.trim())
                          .filter(Boolean);
                        const hasMod = tokens.some(
                          (tok) => tok.toLowerCase() === mod.toLowerCase()
                        );
                        return (
                          <button
                            key={mod}
                            type="button"
                            className={`val-mode-btn val-mono ${hasMod ? "is-active" : ""}`}
                            style={{ padding: "4px 10px", fontSize: 11.5 }}
                            onClick={() => {
                              const nextTokens = hasMod
                                ? tokens.filter(
                                    (tok) => tok.toLowerCase() !== mod.toLowerCase()
                                  )
                                : [mod, ...tokens];
                              updateSlot({
                                action: {
                                  ...activeSlot.action,
                                  type: "shortcut",
                                  target: nextTokens.join("+"),
                                },
                              });
                            }}
                          >
                            {mod}
                          </button>
                        );
                      })}
                    </div>

                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
                      <span className="val-kicker">{t.editor.presetsLabel}</span>
                      {SHORTCUT_PRESETS.map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          className="val-btn"
                          style={{ padding: "3px 9px", fontSize: 11 }}
                          onClick={() =>
                            updateSlot({
                              action: {
                                ...activeSlot.action,
                                type: "shortcut",
                                target: preset,
                              },
                            })
                          }
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {activeSlot.action.type === "system" && (
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(3, 1fr)",
                      gap: 6,
                    }}
                  >
                    {SYSTEM_ACTIONS.map((sa) => {
                      const active = activeSlot.action.target === sa.id;
                      const saLabel = t.systemActions[sa.id];
                      return (
                        <button
                          key={sa.id}
                          type="button"
                          onClick={() =>
                            updateSlot({
                              label: isDefaultSlotLabel(activeSlot.label)
                                ? saLabel
                                : activeSlot.label,
                              icon: { kind: "lucide", value: sa.icon },
                              action: { type: "system", target: sa.id, args: "" },
                            })
                          }
                          className={`val-mode-btn ${active ? "is-active" : ""}`}
                          style={{ justifyContent: "flex-start", padding: "8px 10px" }}
                        >
                          {saLabel}
                        </button>
                      );
                    })}
                  </div>
                )}

                {activeSlot.action.type === "command" && (
                  <input
                    className="val-input val-mono"
                    value={activeSlot.action.target}
                    placeholder={t.editor.commandPlaceholder}
                    onChange={(e) =>
                      updateSlot({
                        action: { ...activeSlot.action, target: e.target.value },
                      })
                    }
                  />
                )}

                {activeSlot.action.type === "text" && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    <textarea
                      className="val-input val-textarea"
                      aria-label={t.actions.text}
                      value={activeSlot.action.target}
                      placeholder={t.editor.textPlaceholder}
                      onChange={(e) =>
                        updateSlot({
                          action: { ...activeSlot.action, target: e.target.value },
                        })
                      }
                    />

                    <div className="val-row">
                      <div>
                        <div style={{ fontSize: 12.5, fontWeight: 700 }}>{t.editor.textModeTitle}</div>
                        <div style={{ fontSize: 11, color: "var(--val-muted)", marginTop: 1 }}>
                          {(activeSlot.action.textMode ?? "unicode") === "paste"
                            ? t.editor.textModePasteDesc
                            : t.editor.textModeUnicodeDesc}
                        </div>
                      </div>
                      <div style={{ display: "flex", gap: 4, flexShrink: 0 }}>
                        {(
                          [
                            { id: "unicode", label: t.editor.textModeUnicodeBtn },
                            { id: "paste", label: t.editor.textModePasteBtn },
                          ] as Array<{ id: TextDeliveryMode; label: string }>
                        ).map((m) => {
                          const curMode = activeSlot.action.textMode ?? "unicode";
                          return (
                            <button
                              key={m.id}
                              type="button"
                              className={`val-mode-btn ${curMode === m.id ? "is-active" : ""}`}
                              onClick={() =>
                                updateSlot({
                                  action: { ...activeSlot.action, textMode: m.id },
                                })
                              }
                            >
                              {m.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="val-row">
                      <div>
                        <div style={{ fontSize: 12.5, fontWeight: 700 }}>
                          {t.editor.textAutoEnterTitle}
                        </div>
                        <div style={{ fontSize: 11, color: "var(--val-muted)", marginTop: 1 }}>
                          {t.editor.textAutoEnterDesc}
                        </div>
                      </div>
                      <ValorantBinaryToggle
                        checked={Boolean(activeSlot.action.pressEnter)}
                        ariaLabel={t.editor.textAutoEnterAria}
                        onToggle={() =>
                          updateSlot({
                            action: {
                              ...activeSlot.action,
                              pressEnter: !activeSlot.action.pressEnter,
                            },
                          })
                        }
                      />
                    </div>
                  </div>
                )}

                {activeSlot.action.type === "none" && (
                  <div
                    style={{
                      padding: "18px 16px",
                      border: "1px dashed var(--val-border)",
                      background: "rgba(11, 18, 25, 0.45)",
                      fontSize: 12,
                      color: "var(--val-muted)",
                    }}
                  >
                    {t.editor.emptyActionHint}
                  </div>
                )}
              </div>
            </div>
          </section>
        </main>
      )}

      {/* Signature Valorant Exit Confirmation Modal */}
      {showClosePrompt && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="close-prompt-title"
          onClick={() => setShowClosePrompt(false)}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 50,
            background: "rgba(11, 18, 25, 0.85)",
            backdropFilter: "blur(4px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 20,
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              position: "relative",
              width: "100%",
              maxWidth: 440,
              background: "var(--val-bg-surface)",
              border: "1px solid var(--val-border-strong)",
              borderTop: "3px solid var(--val-crimson)",
              padding: "24px 26px",
              boxShadow: "0 24px 64px rgba(0, 0, 0, 0.7)",
              display: "flex",
              flexDirection: "column",
              gap: 18,
            }}
          >
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span
                  style={{
                    width: 6,
                    height: 6,
                    background: "var(--val-crimson)",
                    transform: "rotate(45deg)",
                  }}
                />
                <span className="val-kicker" style={{ color: "var(--val-crimson)" }}>
                  {t.closeDialog.kicker}
                </span>
              </div>

              <h2
                id="close-prompt-title"
                style={{
                  margin: "8px 0 0",
                  fontSize: 18,
                  fontWeight: 700,
                  letterSpacing: "0.04em",
                  color: "var(--val-cream)",
                }}
              >
                {t.closeDialog.title}
              </h2>
              <p
                style={{
                  margin: "8px 0 0",
                  fontSize: 13,
                  lineHeight: 1.6,
                  color: "var(--val-muted)",
                }}
              >
                {t.closeDialog.description}
              </p>
            </div>

            <div
              style={{
                display: "flex",
                justifyContent: "flex-end",
                gap: 8,
                paddingTop: 6,
                borderTop: "1px solid var(--val-border)",
              }}
            >
              <button
                type="button"
                className="val-btn"
                onClick={() => setShowClosePrompt(false)}
              >
                {t.closeDialog.cancel}
              </button>

              <button
                type="button"
                className="val-btn val-btn-cream"
                onClick={() => {
                  setShowClosePrompt(false);
                  void invoke("hide_editor_to_tray");
                }}
              >
                <Minimize2 size={14} /> {t.closeDialog.minimize}
              </button>

              <button
                type="button"
                className="val-btn val-btn-crimson"
                onClick={() => {
                  setShowClosePrompt(false);
                  void invoke("quit_app");
                }}
              >
                <Power size={14} /> {t.closeDialog.quit}
              </button>
            </div>
          </div>
        </div>
      )}
      </div>
    </I18nProvider>
  );
};
