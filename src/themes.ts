import { ThemeId } from "./types";

export interface WheelTheme {
  id: ThemeId;
  name: string;
  accent: string;
  accentBright: string;
  accentSoft: string;
  accentGlow: string;
  sliceBg: string;
  sliceActiveBg: string;
  sliceBorder: string;
  centerBg: string;
  ringColor: string;
  textPrimary: string;
  textMuted: string;
}

export const THEMES: Record<ThemeId, WheelTheme> = {
  "gta-gold": {
    id: "gta-gold",
    name: "經典琥珀",
    accent: "#E5A93C",
    accentBright: "#F3C669",
    accentSoft: "rgba(229, 169, 60, 0.16)",
    accentGlow: "rgba(229, 169, 60, 0.28)",
    sliceBg: "rgba(18, 19, 23, 0.90)",
    sliceActiveBg: "rgba(44, 36, 20, 0.96)",
    sliceBorder: "rgba(255, 255, 255, 0.08)",
    centerBg: "rgba(14, 15, 18, 0.96)",
    ringColor: "rgba(255, 255, 255, 0.10)",
    textPrimary: "#F2F3F5",
    textMuted: "#8E95A2",
  },
  "los-santos-cyan": {
    id: "los-santos-cyan",
    name: "鋼藍",
    accent: "#4FA8D5",
    accentBright: "#84C5E8",
    accentSoft: "rgba(79, 168, 213, 0.16)",
    accentGlow: "rgba(79, 168, 213, 0.28)",
    sliceBg: "rgba(17, 20, 25, 0.90)",
    sliceActiveBg: "rgba(22, 41, 54, 0.96)",
    sliceBorder: "rgba(255, 255, 255, 0.08)",
    centerBg: "rgba(13, 15, 19, 0.96)",
    ringColor: "rgba(255, 255, 255, 0.10)",
    textPrimary: "#F2F3F5",
    textMuted: "#8E95A2",
  },
  "cyber-violet": {
    id: "cyber-violet",
    name: "石青紫",
    accent: "#9B85E8",
    accentBright: "#B9A9F2",
    accentSoft: "rgba(155, 133, 232, 0.16)",
    accentGlow: "rgba(155, 133, 232, 0.28)",
    sliceBg: "rgba(18, 18, 24, 0.90)",
    sliceActiveBg: "rgba(37, 32, 56, 0.96)",
    sliceBorder: "rgba(255, 255, 255, 0.08)",
    centerBg: "rgba(14, 14, 19, 0.96)",
    ringColor: "rgba(255, 255, 255, 0.10)",
    textPrimary: "#F2F3F5",
    textMuted: "#9593A8",
  },
  "tactical-crimson": {
    id: "tactical-crimson",
    name: "朱紅",
    accent: "#D95D52",
    accentBright: "#EA887F",
    accentSoft: "rgba(217, 93, 82, 0.16)",
    accentGlow: "rgba(217, 93, 82, 0.28)",
    sliceBg: "rgba(20, 18, 19, 0.90)",
    sliceActiveBg: "rgba(52, 24, 24, 0.96)",
    sliceBorder: "rgba(255, 255, 255, 0.08)",
    centerBg: "rgba(15, 14, 15, 0.96)",
    ringColor: "rgba(255, 255, 255, 0.10)",
    textPrimary: "#F2F3F5",
    textMuted: "#9A9395",
  },
};
