import React, { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  AppWindow,
  FolderOpen,
  Keyboard,
  Minus,
  Plus,
  RefreshCw,
  X,
} from "lucide-react";
import {
  RunningAppInfo,
  TriggerBinding,
  TriggerKind,
  WheelConfig,
} from "../types";
import { useI18n } from "../i18n";
import { keyboardEventToCombo, keyboardEventToSingleKey } from "../utils/hotkey";
import {
  MouseTriggerDiagram,
  ValorantBinaryToggle,
  ValorantSectionHeader,
} from "./HudPrimitives";

interface TriggerExceptionsTabProps {
  config: WheelConfig;
  onUpdateConfig: (nextCfg: WheelConfig) => void;
}

const TRIGGER_KIND_ORDER: TriggerKind[] = [
  "middle_double",
  "middle_hold",
  "xbutton1",
  "xbutton2",
  "hotkey",
  "key_hold",
  "disabled",
];

const HOTKEY_PRESETS = ["Alt+Space", "Ctrl+Alt+W", "Alt+Q", "F8"];
const HOLD_KEY_PRESETS = ["F8", "Backquote", "CapsLock", "V"];

function extractExeBasename(raw: string): string {
  const cleaned = raw.trim().replace(/^"+|"+$/g, "").trim();
  if (!cleaned) return "";
  const parts = cleaned.split(/[\\/]/);
  return (parts[parts.length - 1] || "").trim().toLowerCase();
}

export const TriggerExceptionsTab: React.FC<TriggerExceptionsTabProps> = ({
  config,
  onUpdateConfig,
}) => {
  const { t } = useI18n();
  const [recordingSlot, setRecordingSlot] = useState<0 | 1 | null>(null);
  const [exeInput, setExeInput] = useState("");
  const [runningApps, setRunningApps] = useState<RunningAppInfo[]>([]);
  const [showRunningPicker, setShowRunningPicker] = useState(false);
  const [loadingApps, setLoadingApps] = useState(false);
  const [pickingExe, setPickingExe] = useState(false);

  useEffect(() => {
    void invoke("set_hotkey_recording", { recording: recordingSlot !== null }).catch(() => {});
    if (recordingSlot === null) return;

    const currentKind = config.triggers[recordingSlot]?.kind;
    const isSingleKeyHold = currentKind === "key_hold";

    const handleKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();

      const result = isSingleKeyHold
        ? keyboardEventToSingleKey(e)
        : keyboardEventToCombo(e);
      if (result === null) return;
      if (result === "cancel") {
        setRecordingSlot(null);
        return;
      }

      const nextTriggers: [TriggerBinding, TriggerBinding] = [
        { ...config.triggers[0] },
        { ...config.triggers[1] },
      ];
      nextTriggers[recordingSlot] = {
        kind: isSingleKeyHold ? "key_hold" : "hotkey",
        hotkey: result,
      };
      setRecordingSlot(null);
      onUpdateConfig({ ...config, triggers: nextTriggers });
    };

    window.addEventListener("keydown", handleKeyDown, true);
    return () => {
      window.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [recordingSlot, config, onUpdateConfig]);

  useEffect(() => {
    return () => {
      void invoke("set_hotkey_recording", { recording: false }).catch(() => {});
    };
  }, []);

  const updateTrigger = (slotIdx: 0 | 1, patch: Partial<TriggerBinding>) => {
    const nextTriggers: [TriggerBinding, TriggerBinding] = [
      { ...config.triggers[0] },
      { ...config.triggers[1] },
    ];
    nextTriggers[slotIdx] = { ...nextTriggers[slotIdx], ...patch };
    if (
      recordingSlot === slotIdx &&
      patch.kind &&
      patch.kind !== "hotkey" &&
      patch.kind !== "key_hold"
    ) {
      setRecordingSlot(null);
    }
    onUpdateConfig({ ...config, triggers: nextTriggers });
  };

  const addExcludedApp = (rawName: string) => {
    const name = extractExeBasename(rawName);
    if (!name) return;
    if (config.excludedApps.includes(name)) {
      setExeInput("");
      return;
    }
    onUpdateConfig({
      ...config,
      excludedApps: [...config.excludedApps, name],
    });
    setExeInput("");
  };

  const removeExcludedApp = (name: string) => {
    onUpdateConfig({
      ...config,
      excludedApps: config.excludedApps.filter((item) => item !== name),
    });
  };

  const loadRunningApps = async () => {
    setLoadingApps(true);
    try {
      const list = await invoke<RunningAppInfo[]>("list_running_apps");
      setRunningApps(list);
    } finally {
      setLoadingApps(false);
    }
  };

  const handleToggleRunningPicker = () => {
    const nextOpen = !showRunningPicker;
    setShowRunningPicker(nextOpen);
    if (nextOpen) {
      void loadRunningApps();
    }
  };

  const handleBrowseExe = async () => {
    if (pickingExe) return;
    setPickingExe(true);
    try {
      const path = await invoke<string | null>("pick_target_file");
      if (path) {
        addExcludedApp(path);
      }
    } finally {
      setPickingExe(false);
    }
  };

  const hasMiddleDouble = config.triggers.some((t) => t.kind === "middle_double");
  const hasHoldTrigger = config.triggers.some(
    (t) => t.kind === "middle_hold" || (t.kind === "key_hold" && t.hotkey.trim().length > 0)
  );
  const hasAnyActiveTrigger = config.triggers.some(
    (t) =>
      t.kind === "middle_double" ||
      t.kind === "middle_hold" ||
      t.kind === "xbutton1" ||
      t.kind === "xbutton2" ||
      ((t.kind === "hotkey" || t.kind === "key_hold") && t.hotkey.trim().length > 0)
  );

  return (
    <main
      style={{
        display: "grid",
        gridTemplateColumns: "minmax(480px, 1.12fr) 1fr",
        minHeight: 0,
        height: "100%",
        background: "var(--val-bg-base)",
      }}
    >
      {/* Left Column: Controls, Sensitivity, Boot Options */}
      <section
        style={{
          overflowY: "auto",
          minHeight: 0,
          borderRight: "1px solid var(--val-border)",
          padding: "14px 24px",
          display: "flex",
          flexDirection: "column",
          gap: 14,
        }}
      >
        {/* Hardware Binding Overview */}
        <div
          style={{
            padding: "8px 14px",
            background: "rgba(236, 232, 225, 0.025)",
            border: "1px solid var(--val-border)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 16,
          }}
        >
          <MouseTriggerDiagram triggers={config.triggers} />
          <div style={{ textAlign: "right" }}>
            <div className="val-kicker" style={{ color: "var(--val-crimson)" }}>
              {t.triggersPage.operationTitle}
            </div>
            <div style={{ fontSize: 11.5, color: "var(--val-muted)", marginTop: 2 }}>
              {t.triggersPage.operationDesc}
            </div>
          </div>
        </div>

        {/* Section 1: Keybinds */}
        <div>
          <ValorantSectionHeader title={t.triggersPage.sectionKeybinds} tag="KEYBINDS" />

          {!hasAnyActiveTrigger && (
            <div
              style={{
                padding: "8px 12px",
                marginBottom: 6,
                background: "var(--val-crimson-soft)",
                borderLeft: "3px solid var(--val-crimson)",
                color: "var(--val-cream)",
                fontSize: 12,
              }}
            >
              {t.triggersPage.allDisabledWarn}
            </div>
          )}

          {([0, 1] as const).map((slotIdx) => {
            const binding = config.triggers[slotIdx];
            const isRecording = recordingSlot === slotIdx;

            return (
              <div
                key={slotIdx}
                className="val-row"
                style={{
                  flexDirection: "column",
                  alignItems: "stretch",
                  gap: 8,
                  padding: "9px 14px",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 12,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
                    <span style={{ fontSize: 12.5, fontWeight: 700, color: "var(--val-cream)" }}>
                      {slotIdx === 0 ? t.triggersPage.primaryTitle : t.triggersPage.secondaryTitle}
                    </span>
                    <span style={{ fontSize: 11, color: "var(--val-muted)" }}>
                      {slotIdx === 0 ? t.triggersPage.primaryDesc : t.triggersPage.secondaryDesc}
                    </span>
                  </div>

                  <span
                    className="val-keybind-slot"
                    style={{
                      padding: "4px 10px",
                      minWidth: 96,
                      borderColor:
                        binding.kind === "disabled" ? "var(--val-border)" : "var(--val-crimson)",
                      color:
                        binding.kind === "disabled" ? "var(--val-dim)" : "var(--val-cream)",
                    }}
                  >
                    {binding.kind === "disabled"
                      ? t.triggersPage.unboundBadge
                      : binding.kind === "hotkey"
                      ? binding.hotkey || t.triggersPage.hotkeyPending
                      : binding.kind === "key_hold"
                      ? binding.hotkey
                        ? t.triggersPage.holdPrefixBadge(binding.hotkey)
                        : t.triggersPage.holdKeyPending
                      : t.triggersPage.triggerKinds[binding.kind]}
                  </span>
                </div>

                <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                  {TRIGGER_KIND_ORDER.map((kindId) => (
                    <button
                      key={kindId}
                      type="button"
                      className={`val-mode-btn ${binding.kind === kindId ? "is-active" : ""}`}
                      style={{ padding: "5px 9px", fontSize: 11.5 }}
                      onClick={() =>
                        updateTrigger(slotIdx, {
                          kind: kindId,
                          hotkey:
                            kindId === "hotkey"
                              ? binding.kind === "hotkey" && binding.hotkey
                                ? binding.hotkey
                                : "Alt+Space"
                              : kindId === "key_hold"
                              ? binding.kind === "key_hold" && binding.hotkey
                                ? binding.hotkey
                                : "F8"
                              : binding.hotkey,
                        })
                      }
                    >
                      {t.triggersPage.triggerKinds[kindId]}
                    </button>
                  ))}
                </div>

                {(binding.kind === "hotkey" || binding.kind === "key_hold") && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 6, paddingTop: 1 }}>
                    <div style={{ display: "flex", gap: 8 }}>
                      <input
                        className="val-input val-mono"
                        style={{ padding: "6px 10px" }}
                        aria-label={t.triggersPage.hotkeyInputAria(
                          slotIdx + 1,
                          binding.kind === "key_hold"
                        )}
                        value={binding.hotkey}
                        placeholder={
                          binding.kind === "key_hold"
                            ? t.triggersPage.holdKeyPlaceholder
                            : t.triggersPage.hotkeyPlaceholder
                        }
                        onChange={(e) => updateTrigger(slotIdx, { hotkey: e.target.value })}
                      />
                      <button
                        type="button"
                        className={isRecording ? "val-btn val-btn-crimson" : "val-btn"}
                        style={{ whiteSpace: "nowrap", padding: "5px 12px" }}
                        onClick={() => setRecordingSlot(isRecording ? null : slotIdx)}
                      >
                        <Keyboard size={13} />
                        {isRecording
                          ? t.triggersPage.recordingHoldOrHotkey
                          : binding.kind === "key_hold"
                          ? t.triggersPage.recordHoldKey
                          : t.triggersPage.recordHotkey}
                      </button>
                    </div>

                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                      <span className="val-kicker">
                        {binding.kind === "key_hold"
                          ? t.triggersPage.holdPresetsLabel
                          : t.triggersPage.hotkeyPresetsLabel}
                      </span>
                      {(binding.kind === "key_hold" ? HOLD_KEY_PRESETS : HOTKEY_PRESETS).map(
                        (preset) => (
                          <button
                            key={preset}
                            type="button"
                            className="val-btn"
                            style={{ padding: "2px 8px", fontSize: 11 }}
                            onClick={() => updateTrigger(slotIdx, { hotkey: preset })}
                          >
                            {preset}
                          </button>
                        )
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Section 2: Timing Sensitivity Rows */}
        <div>
          <ValorantSectionHeader title={t.triggersPage.sectionTiming} tag="TIMING" />

          {(
            [
              {
                key: "doubleClickMs" as const,
                title: t.triggersPage.doubleClickTitle,
                desc: t.triggersPage.doubleClickDesc,
                min: 150,
                max: 800,
                value: config.doubleClickMs,
                active: hasMiddleDouble,
                readoutTestId: "double-click-readout",
                decLabel: t.triggersPage.doubleClickDecAria,
                incLabel: t.triggersPage.doubleClickIncAria,
              },
              {
                key: "holdMs" as const,
                title: t.triggersPage.holdTimeTitle,
                desc: t.triggersPage.holdTimeDesc,
                min: 120,
                max: 600,
                value: config.holdMs,
                active: hasHoldTrigger,
                readoutTestId: "hold-ms-readout",
                decLabel: t.triggersPage.holdTimeDecAria,
                incLabel: t.triggersPage.holdTimeIncAria,
              },
            ] as const
          ).map((row) => (
            <div
              key={row.key}
              className="val-row"
              style={{
                alignItems: "center",
                padding: "9px 14px",
                opacity: row.active ? 1 : 0.55,
                transition: "opacity 140ms ease",
              }}
            >
              <div style={{ minWidth: 165 }}>
                <div style={{ fontSize: 12.5, fontWeight: 700, color: "var(--val-cream)" }}>
                  {row.title}
                </div>
                <div style={{ fontSize: 11, color: "var(--val-muted)", marginTop: 1 }}>
                  {row.desc}
                </div>
              </div>

              <div style={{ flex: 1, maxWidth: 320, display: "flex", alignItems: "center", gap: 8 }}>
                <button
                  type="button"
                  className="val-btn"
                  style={{ width: 26, height: 26, padding: 0 }}
                  aria-label={row.decLabel}
                  disabled={row.value <= row.min}
                  onClick={() =>
                    onUpdateConfig({
                      ...config,
                      [row.key]: Math.max(row.min, row.value - 10),
                    })
                  }
                >
                  <Minus size={12} />
                </button>

                <span
                  data-testid={row.readoutTestId}
                  className="val-num-box"
                  style={{ padding: "4px 6px", minWidth: 64 }}
                >
                  {row.value} ms
                </span>

                <input
                  className="val-range"
                  aria-label={row.title}
                  type="range"
                  min={row.min}
                  max={row.max}
                  step={10}
                  value={row.value}
                  onChange={(e) =>
                    onUpdateConfig({
                      ...config,
                      [row.key]: Number(e.target.value),
                    })
                  }
                />

                <button
                  type="button"
                  className="val-btn"
                  style={{ width: 26, height: 26, padding: 0 }}
                  aria-label={row.incLabel}
                  disabled={row.value >= row.max}
                  onClick={() =>
                    onUpdateConfig({
                      ...config,
                      [row.key]: Math.min(row.max, row.value + 10),
                    })
                  }
                >
                  <Plus size={12} />
                </button>
              </div>
            </div>
          ))}
        </div>

        {/* Section 3: Startup & Background Behavior */}
        <div>
          <ValorantSectionHeader title={t.triggersPage.sectionSystem} tag="SYSTEM" />

          <div className="val-row" style={{ padding: "9px 14px" }}>
            <div>
              <div style={{ fontSize: 12.5, fontWeight: 700, color: "var(--val-cream)" }}>
                {t.triggersPage.launchStartupTitle}
              </div>
              <div style={{ fontSize: 11, color: "var(--val-muted)", marginTop: 1 }}>
                {t.triggersPage.launchStartupDesc}
              </div>
            </div>
            <ValorantBinaryToggle
              checked={config.launchOnStartup}
              ariaLabel={t.triggersPage.launchStartupTitle}
              onToggle={() =>
                onUpdateConfig({
                  ...config,
                  launchOnStartup: !config.launchOnStartup,
                })
              }
            />
          </div>

          <div
            className="val-row"
            style={{
              padding: "9px 14px",
              opacity: config.launchOnStartup ? 1 : 0.45,
            }}
          >
            <div>
              <div style={{ fontSize: 12.5, fontWeight: 700, color: "var(--val-cream)" }}>
                {t.triggersPage.startMinimizedTitle}
              </div>
              <div style={{ fontSize: 11, color: "var(--val-muted)", marginTop: 1 }}>
                {t.triggersPage.startMinimizedDesc}
              </div>
            </div>
            <ValorantBinaryToggle
              checked={config.startMinimized}
              ariaLabel={t.triggersPage.startMinimizedTitle}
              disabled={!config.launchOnStartup}
              onToggle={() =>
                onUpdateConfig({
                  ...config,
                  startMinimized: !config.startMinimized,
                })
              }
            />
          </div>
        </div>
      </section>

      {/* Right Column: Exclusion Shield Ledger */}
      <section
        style={{
          overflowY: "auto",
          minHeight: 0,
          background: "var(--val-bg-surface)",
          padding: "20px 26px",
          display: "flex",
          flexDirection: "column",
          gap: 18,
        }}
      >
        <div>
          <ValorantSectionHeader title={t.triggersPage.sectionExclusions} tag="EXCLUSIONS" />

          <div className="val-row">
            <div>
              <div style={{ fontSize: 13, fontWeight: 700, color: "var(--val-cream)" }}>
                {t.triggersPage.excludeFullscreenTitle}
              </div>
              <div style={{ fontSize: 11.5, color: "var(--val-muted)", marginTop: 2 }}>
                {t.triggersPage.excludeFullscreenDesc}
              </div>
            </div>
            <ValorantBinaryToggle
              checked={config.excludeFullscreen}
              ariaLabel={t.triggersPage.excludeFullscreenTitle}
              onToggle={() =>
                onUpdateConfig({
                  ...config,
                  excludeFullscreen: !config.excludeFullscreen,
                })
              }
            />
          </div>

          <div
            className="val-row"
            style={{ flexDirection: "column", alignItems: "stretch", gap: 10 }}
          >
            <div>
              <div style={{ fontSize: 13, fontWeight: 700, color: "var(--val-cream)" }}>
                {t.triggersPage.specifyExeTitle}
              </div>
              <div style={{ fontSize: 11.5, color: "var(--val-muted)", marginTop: 2 }}>
                {t.triggersPage.specifyExeDesc}
              </div>
            </div>

            <div style={{ display: "flex", gap: 8 }}>
              <input
                className="val-input val-mono"
                aria-label={t.triggersPage.exeInputAria}
                value={exeInput}
                placeholder={t.triggersPage.exeInputPlaceholder}
                onChange={(e) => setExeInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addExcludedApp(exeInput);
                  }
                }}
              />
              <button
                type="button"
                className="val-btn val-btn-crimson"
                style={{ whiteSpace: "nowrap" }}
                onClick={() => addExcludedApp(exeInput)}
              >
                <Plus size={13} /> {t.triggersPage.addBtn}
              </button>
            </div>

            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button
                type="button"
                className="val-btn"
                disabled={pickingExe}
                onClick={handleBrowseExe}
              >
                <FolderOpen size={13} /> {t.triggersPage.pickExeBtn}
              </button>
              <button
                type="button"
                className={showRunningPicker ? "val-btn val-btn-cream" : "val-btn"}
                onClick={handleToggleRunningPicker}
              >
                <AppWindow size={13} />
                {showRunningPicker ? t.triggersPage.hideRunningBtn : t.triggersPage.showRunningBtn}
              </button>
            </div>

            {showRunningPicker && (
              <div
                style={{
                  marginTop: 4,
                  background: "var(--val-bg-deep)",
                  border: "1px solid var(--val-border-strong)",
                  padding: 10,
                  display: "flex",
                  flexDirection: "column",
                  gap: 8,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    fontSize: 11.5,
                    color: "var(--val-muted)",
                  }}
                >
                  <span>{t.triggersPage.runningHint}</span>
                  <button
                    type="button"
                    className="val-btn"
                    style={{ padding: "3px 9px", fontSize: 11 }}
                    disabled={loadingApps}
                    onClick={() => void loadRunningApps()}
                  >
                    <RefreshCw size={11} /> {t.triggersPage.refreshBtn}
                  </button>
                </div>

                <div
                  style={{
                    maxHeight: 168,
                    overflowY: "auto",
                    display: "flex",
                    flexDirection: "column",
                    gap: 4,
                  }}
                >
                  {runningApps.length === 0 ? (
                    <div style={{ fontSize: 12, color: "var(--val-dim)", padding: "8px 4px" }}>
                      {loadingApps ? t.triggersPage.scanningRunning : t.triggersPage.noRunningApps}
                    </div>
                  ) : (
                    runningApps.map((app) => {
                      const alreadyAdded = config.excludedApps.includes(app.processName);
                      return (
                        <button
                          key={app.processName}
                          type="button"
                          className="val-btn"
                          disabled={alreadyAdded}
                          onClick={() => addExcludedApp(app.processName)}
                          style={{
                            justifyContent: "space-between",
                            padding: "6px 10px",
                            opacity: alreadyAdded ? 0.45 : 1,
                          }}
                        >
                          <span
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: 8,
                              minWidth: 0,
                              overflow: "hidden",
                            }}
                          >
                            <strong className="val-mono" style={{ fontSize: 11.5 }}>
                              {app.processName}
                            </strong>
                            <span
                              style={{
                                fontSize: 11.5,
                                color: "var(--val-muted)",
                                overflow: "hidden",
                                textOverflow: "ellipsis",
                                whiteSpace: "nowrap",
                              }}
                            >
                              {app.title}
                            </span>
                          </span>
                          <span
                            className="val-mono"
                            style={{ fontSize: 11, color: "var(--val-crimson)", flexShrink: 0 }}
                          >
                            {alreadyAdded ? t.triggersPage.alreadyAddedTag : t.triggersPage.addTag}
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Excluded Apps Roster */}
        <div style={{ flex: 1, display: "flex", flexDirection: "column" }}>
          <ValorantSectionHeader
            title={t.triggersPage.sectionActiveRules(config.excludedApps.length)}
            tag="ACTIVE RULES"
          />

          {config.excludedApps.length === 0 ? (
            <div
              style={{
                flex: 1,
                border: "1px dashed var(--val-border)",
                background: "rgba(11, 18, 25, 0.45)",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                gap: 6,
                color: "var(--val-dim)",
                fontSize: 12,
                padding: 24,
                textAlign: "center",
              }}
            >
              <span>{t.triggersPage.noExcludedApps}</span>
              <span style={{ fontSize: 11 }}>{t.triggersPage.trayPauseTip}</span>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column" }}>
              {config.excludedApps.map((procName) => (
                <div key={procName} className="val-row" style={{ padding: "9px 14px" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <span
                      style={{
                        width: 6,
                        height: 6,
                        background: "var(--val-crimson)",
                        transform: "rotate(45deg)",
                      }}
                    />
                    <span className="val-mono" style={{ fontSize: 12.5, fontWeight: 700 }}>
                      {procName}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="val-btn"
                    style={{ padding: "4px 10px", fontSize: 11.5 }}
                    aria-label={t.triggersPage.removeExeAria(procName)}
                    onClick={() => removeExcludedApp(procName)}
                  >
                    <X size={12} /> {t.triggersPage.removeBtn}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </main>
  );
};
