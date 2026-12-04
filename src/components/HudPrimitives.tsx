import React from "react";
import { useI18n } from "../i18n";
import { TriggerBinding } from "../types";

export const ValorantSectionHeader: React.FC<{
  title: string;
  tag?: string;
}> = ({ title, tag }) => (
  <div
    style={{
      display: "flex",
      alignItems: "center",
      gap: 10,
      marginBottom: 6,
    }}
  >
    <span
      style={{
        width: 7,
        height: 7,
        background: "var(--val-crimson)",
        transform: "rotate(45deg)",
        flexShrink: 0,
      }}
    />
    <span
      style={{
        fontSize: 13.5,
        fontWeight: 700,
        letterSpacing: "0.06em",
        color: "var(--val-cream)",
      }}
    >
      {title}
    </span>
    {tag && (
      <span className="val-kicker" style={{ color: "var(--val-dim)" }}>
        // {tag}
      </span>
    )}
    <span
      style={{
        flex: 1,
        height: 1,
        background: "rgba(236, 232, 225, 0.14)",
      }}
    />
  </div>
);

export const ValorantBinaryToggle: React.FC<{
  checked: boolean;
  ariaLabel: string;
  disabled?: boolean;
  offLabel?: string;
  onLabel?: string;
  onToggle: () => void;
}> = ({
  checked,
  ariaLabel,
  disabled = false,
  offLabel,
  onLabel,
  onToggle,
}) => {
  const { t } = useI18n();
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      className="val-binary"
      onClick={onToggle}
    >
      <span className={`val-binary-cell ${!checked ? "is-off-active" : ""}`}>
        {offLabel ?? t.binary.off}
      </span>
      <span className={`val-binary-cell ${checked ? "is-on-active" : ""}`}>
        {onLabel ?? t.binary.on}
      </span>
    </button>
  );
};

export const CornerBrackets: React.FC<{
  color?: string;
  size?: number;
  inset?: number;
}> = ({ color = "rgba(236, 232, 225, 0.28)", size = 10, inset = 0 }) => {
  const arm = `${size}px`;
  const pos = `${inset}px`;
  const border = `1.5px solid ${color}`;

  return (
    <div style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
      <span style={{ position: "absolute", top: pos, left: pos, width: arm, height: arm, borderTop: border, borderLeft: border }} />
      <span style={{ position: "absolute", top: pos, right: pos, width: arm, height: arm, borderTop: border, borderRight: border }} />
      <span style={{ position: "absolute", bottom: pos, left: pos, width: arm, height: arm, borderBottom: border, borderLeft: border }} />
      <span style={{ position: "absolute", bottom: pos, right: pos, width: arm, height: arm, borderBottom: border, borderRight: border }} />
    </div>
  );
};

export const VernierTicks: React.FC<{
  marks: string[];
}> = ({ marks }) => {
  const totalTicks = 25;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-end",
          height: 7,
          padding: "0 2px",
        }}
      >
        {Array.from({ length: totalTicks }).map((_, i) => {
          const isMajor = i === 0 || i === totalTicks - 1 || i % 6 === 0;
          return (
            <span
              key={i}
              style={{
                width: 1,
                height: isMajor ? 6 : 3,
                background: isMajor ? "rgba(236, 232, 225, 0.34)" : "rgba(236, 232, 225, 0.14)",
              }}
            />
          );
        })}
      </div>
      <div
        className="val-mono"
        style={{
          display: "flex",
          justifyContent: "space-between",
          fontSize: 9.5,
          color: "var(--val-dim)",
        }}
      >
        {marks.map((m) => (
          <span key={m}>{m}</span>
        ))}
      </div>
    </div>
  );
};

export const MouseTriggerDiagram: React.FC<{
  triggers: [TriggerBinding, TriggerBinding];
}> = ({ triggers }) => {
  const { t } = useI18n();
  const middleDoubleActive = triggers.some((tr) => tr.kind === "middle_double");
  const middleHoldActive = triggers.some((tr) => tr.kind === "middle_hold");
  const middleActive = middleDoubleActive || middleHoldActive;
  const xb1Active = triggers.some((tr) => tr.kind === "xbutton1");
  const xb2Active = triggers.some((tr) => tr.kind === "xbutton2");
  const hotkeys = triggers.filter(
    (tr) => (tr.kind === "hotkey" || tr.kind === "key_hold") && tr.hotkey.trim()
  );

  return (
    <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
      <svg width={44} height={60} viewBox="0 0 64 90" aria-hidden="true">
        <path
          d="M16 18 C16 8, 48 8, 48 18 L51 64 C51 78, 42 84, 32 84 C22 84, 13 78, 13 64 Z"
          fill="#0B1219"
          stroke="rgba(236, 232, 225, 0.28)"
          strokeWidth={1.6}
        />
        <line x1={15} y1={36} x2={49} y2={36} stroke="rgba(236, 232, 225, 0.16)" strokeWidth={1.2} />
        <line x1={32} y1={11} x2={32} y2={36} stroke="rgba(236, 232, 225, 0.16)" strokeWidth={1.2} />

        <rect
          x={28.5}
          y={16}
          width={7}
          height={15}
          rx={1}
          fill={middleActive ? "#FF4655" : "#1D2A37"}
          stroke={middleActive ? "#ECE8E1" : "rgba(236, 232, 225, 0.25)"}
          strokeWidth={1.2}
        />

        <rect
          x={9.5}
          y={39}
          width={5}
          height={11}
          fill={xb2Active ? "#FF4655" : "#1D2A37"}
          stroke={xb2Active ? "#ECE8E1" : "rgba(236, 232, 225, 0.28)"}
          strokeWidth={1}
        />

        <rect
          x={9.5}
          y={53}
          width={5}
          height={11}
          fill={xb1Active ? "#FF4655" : "#1D2A37"}
          stroke={xb1Active ? "#ECE8E1" : "rgba(236, 232, 225, 0.28)"}
          strokeWidth={1}
        />
      </svg>

      <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
        <div className="val-kicker">{t.triggersPage.hardwareHeader}</div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
          {middleDoubleActive && (
            <span className="val-keybind-slot" style={{ minWidth: "auto", padding: "3px 10px", borderColor: "var(--val-crimson)" }}>
              {t.triggersPage.middleDoubleBadge}
            </span>
          )}
          {middleHoldActive && (
            <span className="val-keybind-slot" style={{ minWidth: "auto", padding: "3px 10px", borderColor: "var(--val-crimson)" }}>
              {t.triggersPage.middleHoldBadge}
            </span>
          )}
          {xb1Active && (
            <span className="val-keybind-slot" style={{ minWidth: "auto", padding: "3px 10px", borderColor: "var(--val-crimson)" }}>
              {t.triggersPage.xbutton1Badge}
            </span>
          )}
          {xb2Active && (
            <span className="val-keybind-slot" style={{ minWidth: "auto", padding: "3px 10px", borderColor: "var(--val-crimson)" }}>
              {t.triggersPage.xbutton2Badge}
            </span>
          )}
          {hotkeys.map((hk, i) => (
            <span key={`${hk.kind}-${hk.hotkey}-${i}`} className="val-keybind-slot" style={{ minWidth: "auto", padding: "3px 10px", borderColor: "var(--val-crimson)" }}>
              {hk.kind === "key_hold"
                ? t.triggersPage.holdPrefixBadge(hk.hotkey)
                : hk.hotkey}
            </span>
          ))}
          {!middleActive && !xb1Active && !xb2Active && hotkeys.length === 0 && (
            <span style={{ fontSize: 12, color: "var(--val-dim)" }}>
              {t.triggersPage.unboundBadge}
            </span>
          )}
        </div>
      </div>
    </div>
  );
};
