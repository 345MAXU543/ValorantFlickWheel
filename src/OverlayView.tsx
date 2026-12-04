import React, { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { FlickWheelSvg } from "./components/FlickWheelSvg";
import { I18nProvider } from "./i18n";
import { playConfirmSound, playOpenSound, playTickSound } from "./sounds";
import { OverlayStatePayload, WheelConfig } from "./types";

const DEFAULT_CONFIG: WheelConfig = {
  slotsCount: 8,
  theme: "gta-gold",
  wheelSize: 460,
  deadzonePx: 42,
  doubleClickMs: 380,
  holdMs: 220,
  soundEnabled: true,
  triggers: [
    { kind: "middle_double", hotkey: "" },
    { kind: "disabled", hotkey: "" },
  ],
  excludedApps: [],
  excludeFullscreen: false,
  launchOnStartup: false,
  startMinimized: true,
  language: "zh-TW",
  slots: [],
};

export const OverlayView: React.FC = () => {
  const [config, setConfig] = useState<WheelConfig>(DEFAULT_CONFIG);
  const [overlayState, setOverlayState] = useState<OverlayStatePayload>({
    open: false,
    selectedIndex: null,
    cursorAngleDeg: null,
    selectionSource: "none",
    centerX: 0,
    centerY: 0,
  });
  const [openSeq, setOpenSeq] = useState(0);

  const prevOpenRef = useRef(false);
  const prevIndexRef = useRef<number | null>(null);
  const soundEnabledRef = useRef(true);

  useEffect(() => {
    soundEnabledRef.current = config.soundEnabled;
  }, [config.soundEnabled]);

  useEffect(() => {
    invoke<WheelConfig>("get_config")
      .then((cfg) => setConfig(cfg))
      .catch(() => {});

    const unlistenConfig = listen<WheelConfig>("wheel:config-updated", (ev) => {
      setConfig(ev.payload);
    });

    const unlistenState = listen<OverlayStatePayload>("wheel:state", (ev) => {
      const next = ev.payload;
      if (next.open && !prevOpenRef.current) {
        setOpenSeq((s) => s + 1);
        playOpenSound(soundEnabledRef.current);
      } else if (
        next.open &&
        next.selectedIndex !== null &&
        next.selectedIndex !== prevIndexRef.current
      ) {
        playTickSound(soundEnabledRef.current);
      }
      prevOpenRef.current = next.open;
      prevIndexRef.current = next.selectedIndex;
      setOverlayState(next);
    });

    const unlistenConfirm = listen<number>("wheel:confirm", () => {
      playConfirmSound(soundEnabledRef.current);
    });

    invoke<OverlayStatePayload>("get_overlay_state")
      .then((initial) => {
        if (initial.open) {
          prevOpenRef.current = true;
          prevIndexRef.current = initial.selectedIndex;
          setOpenSeq((s) => s + 1);
          setOverlayState(initial);
        }
      })
      .catch(() => {});

    return () => {
      unlistenConfig.then((fn) => fn());
      unlistenState.then((fn) => fn());
      unlistenConfirm.then((fn) => fn());
    };
  }, []);

  if (!overlayState.open || config.slots.length === 0) {
    return <div style={{ width: "100%", height: "100%", background: "transparent" }} />;
  }

  return (
    <div
      style={{
        width: "100vw",
        height: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "transparent",
        overflow: "hidden",
      }}
    >
      <div key={openSeq} className="wheel-pop-enter">
        <I18nProvider locale={config.language}>
          <FlickWheelSvg
            slots={config.slots}
            slotsCount={config.slotsCount}
            selectedIndex={overlayState.selectedIndex}
            cursorAngleDeg={overlayState.cursorAngleDeg}
            themeId={config.theme}
            sizePx={config.wheelSize + 70}
            showControlHints={true}
          />
        </I18nProvider>
      </div>
    </div>
  );
};
