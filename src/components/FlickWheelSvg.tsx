import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowLeftRight, Crosshair } from "lucide-react";
import { TranslationBundle, useI18n } from "../i18n";
import { SlotIconView } from "../icons";
import { THEMES } from "../themes";
import { ThemeId, WheelSlot } from "../types";

interface FlickWheelSvgProps {
  slots: WheelSlot[];
  slotsCount: number;
  selectedIndex: number | null;
  cursorAngleDeg?: number | null;
  themeId: ThemeId;
  sizePx: number;
  interactive?: boolean;
  showControlHints?: boolean;
  onSelectSlot?: (index: number) => void;
  onSwapSlots?: (fromIndex: number, toIndex: number) => void;
}

type RgbaTuple = [number, number, number, number];

function parseColor(raw: string): RgbaTuple {
  const s = raw.trim();
  if (s.startsWith("#")) {
    const hex = s.slice(1);
    if (hex.length === 3) {
      return [
        parseInt(hex[0] + hex[0], 16),
        parseInt(hex[1] + hex[1], 16),
        parseInt(hex[2] + hex[2], 16),
        1,
      ];
    }
    if (hex.length >= 6) {
      return [
        parseInt(hex.slice(0, 2), 16),
        parseInt(hex.slice(2, 4), 16),
        parseInt(hex.slice(4, 6), 16),
        1,
      ];
    }
  }
  const m = s.match(/rgba?\(([^)]+)\)/i);
  if (m) {
    const parts = m[1].split(",").map((p) => Number(p.trim()));
    return [
      parts[0] || 0,
      parts[1] || 0,
      parts[2] || 0,
      parts[3] !== undefined && !Number.isNaN(parts[3]) ? parts[3] : 1,
    ];
  }
  return [30, 34, 42, 1];
}

function lerpColor(a: RgbaTuple, b: RgbaTuple, t: number): string {
  const clamped = Math.max(0, Math.min(1, t));
  const r = Math.round(a[0] + (b[0] - a[0]) * clamped);
  const g = Math.round(a[1] + (b[1] - a[1]) * clamped);
  const bl = Math.round(a[2] + (b[2] - a[2]) * clamped);
  const al = +(a[3] + (b[3] - a[3]) * clamped).toFixed(3);
  return `rgba(${r}, ${g}, ${bl}, ${al})`;
}

function angularDistDeg(a: number, b: number): number {
  const diff = Math.abs(((a - b + 540) % 360) - 180);
  return diff;
}

function shortestAngleStep(fromDeg: number, toDeg: number, alpha: number): number {
  const delta = ((toDeg - fromDeg + 540) % 360) - 180;
  return (fromDeg + delta * alpha + 360) % 360;
}

function computeWaveWeight(
  angleDeg: number,
  sectorCenterDeg: number,
  slotsCount: number,
  lift: number
): number {
  if (lift <= 0.001) return 0;
  const sliceDeg = 360 / slotsCount;
  const spread = sliceDeg * (slotsCount <= 4 ? 1.42 : 1.56);
  const diff = angularDistDeg(angleDeg, sectorCenterDeg);
  if (diff >= spread) return 0;
  const u = 1 - diff / spread;
  // C1 smooth bell curve so adjacent sectors lift progressively as pointer sweeps toward them
  const cosine = 0.5 - 0.5 * Math.cos(Math.PI * u);
  return lift * cosine;
}

function polarToCartesian(r: number, clockwiseFromNorthDeg: number): [number, number] {
  const rad = ((clockwiseFromNorthDeg - 90) * Math.PI) / 180;
  return [r * Math.cos(rad), r * Math.sin(rad)];
}

function buildSectorPath(
  rInner: number,
  rOuter: number,
  centerDeg: number,
  sliceDeg: number,
  gapPx: number
): string {
  const halfInnerGapDeg = (gapPx / Math.max(rInner, 1)) * (180 / Math.PI) * 0.5;
  const halfOuterGapDeg = (gapPx / Math.max(rOuter, 1)) * (180 / Math.PI) * 0.5;

  const halfSlice = sliceDeg / 2;
  const innerStart = centerDeg - halfSlice + halfInnerGapDeg;
  const innerEnd = centerDeg + halfSlice - halfInnerGapDeg;
  const outerStart = centerDeg - halfSlice + halfOuterGapDeg;
  const outerEnd = centerDeg + halfSlice - halfOuterGapDeg;

  const [ox1, oy1] = polarToCartesian(rOuter, outerStart);
  const [ox2, oy2] = polarToCartesian(rOuter, outerEnd);
  const [ix2, iy2] = polarToCartesian(rInner, innerEnd);
  const [ix1, iy1] = polarToCartesian(rInner, innerStart);

  const largeArc = sliceDeg - halfOuterGapDeg * 2 > 180 ? 1 : 0;

  return [
    `M ${ox1.toFixed(2)} ${oy1.toFixed(2)}`,
    `A ${rOuter} ${rOuter} 0 ${largeArc} 1 ${ox2.toFixed(2)} ${oy2.toFixed(2)}`,
    `L ${ix2.toFixed(2)} ${iy2.toFixed(2)}`,
    `A ${rInner} ${rInner} 0 ${largeArc} 0 ${ix1.toFixed(2)} ${iy1.toFixed(2)}`,
    "Z",
  ].join(" ");
}

function summarizeAction(slot: WheelSlot, tr: TranslationBundle): string {
  if (slot.subtitle.trim()) return slot.subtitle;
  const raw = slot.action.target.trim();
  if (slot.action.type === "text") {
    const compact = slot.action.target.replace(/\s+/g, " ").trim();
    return compact || tr.actions.text;
  }
  if (!raw || slot.action.type === "none") return tr.wheel.unassigned;
  if (slot.action.type === "app") {
    const parts = raw.split(/[\\/]/);
    return parts[parts.length - 1] || raw;
  }
  return raw;
}

export const FlickWheelSvg: React.FC<FlickWheelSvgProps> = React.memo(
  ({
    slots,
    slotsCount,
    selectedIndex,
    cursorAngleDeg,
    themeId,
    sizePx,
    interactive = false,
    showControlHints = true,
    onSelectSlot,
    onSwapSlots,
  }) => {
    const { t } = useI18n();
    const theme = THEMES[themeId] ?? THEMES["gta-gold"];
    const visibleSlots = slots.slice(0, slotsCount);
    const sliceDeg = 360 / slotsCount;

    const [dragFromIdx, setDragFromIdx] = useState<number | null>(null);
    const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);

    const svgRef = useRef<SVGSVGElement | null>(null);
    const groupRefs = useRef<Array<SVGGElement | null>>([]);
    const pathRefs = useRef<Array<SVGPathElement | null>>([]);
    const iconRefs = useRef<Array<HTMLDivElement | null>>([]);
    const pointerRef = useRef<SVGGElement | null>(null);

    const dragMetaRef = useRef<{
      fromIdx: number;
      startX: number;
      startY: number;
      active: boolean;
      overIdx: number | null;
    } | null>(null);
    const suppressNextClickRef = useRef(false);
    const onSwapRef = useRef(onSwapSlots);
    onSwapRef.current = onSwapSlots;

    // Live interactive hover angle in Settings (zero React re-renders)
    const hoverRef = useRef<{ active: boolean; angleDeg: number }>({
      active: false,
      angleDeg: 0,
    });

    const initialAngle =
      cursorAngleDeg !== null && cursorAngleDeg !== undefined
        ? cursorAngleDeg
        : selectedIndex !== null
        ? selectedIndex * sliceDeg
        : 0;
    const initialLift = cursorAngleDeg != null || selectedIndex !== null ? 1 : 0;

    // Continuous spring animation state driven by requestAnimationFrame
    const animRef = useRef<{
      curAngle: number;
      curLift: number;
      weights: number[];
      lastTs: number;
      rafId: number | null;
    }>({
      curAngle: initialAngle,
      curLift: initialLift,
      weights: Array.from({ length: 12 }, (_, idx) =>
        idx < slotsCount
          ? computeWaveWeight(initialAngle, idx * sliceDeg, slotsCount, initialLift)
          : 0
      ),
      lastTs: 0,
      rafId: null,
    });

    const targetRef = useRef({
      slotsCount,
      selectedIndex,
      cursorAngleDeg,
      interactive,
      dragFromIdx,
      dragOverIdx,
      theme,
      slotAccents: visibleSlots.map((s) => s.accentColor || theme.accent),
    });

    targetRef.current = {
      slotsCount,
      selectedIndex,
      cursorAngleDeg,
      interactive,
      dragFromIdx,
      dragOverIdx,
      theme,
      slotAccents: visibleSlots.map((s) => s.accentColor || theme.accent),
    };

    const applyVisualsFromWeights = useRef<(snap?: boolean) => boolean>(() => false);

    applyVisualsFromWeights.current = (snap = false) => {
      const cfg = targetRef.current;
      const anim = animRef.current;
      const n = cfg.slotsCount;
      const stepDeg = 360 / n;

      const baseBg = parseColor(cfg.theme.sliceBg);
      const activeBg = parseColor(cfg.theme.sliceActiveBg);
      const neighborBg: RgbaTuple = [
        Math.min(255, Math.round(baseBg[0] * 0.48 + activeBg[0] * 0.52 + 8)),
        Math.min(255, Math.round(baseBg[1] * 0.48 + activeBg[1] * 0.52 + 8)),
        Math.min(255, Math.round(baseBg[2] * 0.48 + activeBg[2] * 0.52 + 10)),
        0.94,
      ];
      const baseStroke = parseColor(cfg.theme.sliceBorder);
      const midStroke: RgbaTuple = [236, 232, 225, 0.34];

      // Determine continuous target angle & lift
      let hasTarget = false;
      let targetAngle = anim.curAngle;
      let targetLift = 0;

      if (cfg.dragFromIdx !== null && cfg.dragOverIdx !== null) {
        hasTarget = true;
        targetAngle = cfg.dragOverIdx * stepDeg;
        targetLift = 1;
      } else if (cfg.interactive && hoverRef.current.active) {
        hasTarget = true;
        targetAngle = hoverRef.current.angleDeg;
        targetLift = 1;
      } else if (cfg.cursorAngleDeg !== null && cfg.cursorAngleDeg !== undefined) {
        hasTarget = true;
        targetAngle = cfg.cursorAngleDeg;
        targetLift = 1;
      } else if (cfg.selectedIndex !== null) {
        hasTarget = true;
        targetAngle = cfg.selectedIndex * stepDeg;
        targetLift = 1;
      }

      const now = performance.now();
      const rawDt = anim.lastTs > 0 ? (now - anim.lastTs) / 1000 : 1 / 60;
      const dt = Math.max(0.001, Math.min(0.05, rawDt));
      anim.lastTs = now;

      const alphaAngle = snap ? 1 : 1 - Math.exp(-dt * 28);
      const alphaLift = snap ? 1 : 1 - Math.exp(-dt * 22);
      const alphaWeight = snap ? 1 : 1 - Math.exp(-dt * 24);

      if (hasTarget) {
        if (anim.curLift < 0.03 && !snap) {
          // Snap initial direction immediately on deadzone exit so pointer never whips across wheel
          anim.curAngle = targetAngle;
        } else {
          anim.curAngle = shortestAngleStep(anim.curAngle, targetAngle, alphaAngle);
        }
      }
      anim.curLift = anim.curLift + (targetLift - anim.curLift) * alphaLift;

      let moving =
        Math.abs(targetLift - anim.curLift) > 0.002 ||
        (hasTarget && angularDistDeg(anim.curAngle, targetAngle) > 0.08);

      for (let i = 0; i < n; i++) {
        let wTarget = 0;
        if (cfg.dragFromIdx !== null) {
          wTarget = cfg.dragOverIdx === i && cfg.dragFromIdx !== i ? 1 : 0;
        } else {
          wTarget = computeWaveWeight(anim.curAngle, i * stepDeg, n, anim.curLift);
        }

        const prevW = anim.weights[i] ?? 0;
        const nextW = prevW + (wTarget - prevW) * alphaWeight;
        anim.weights[i] = nextW;
        if (Math.abs(wTarget - nextW) > 0.002) {
          moving = true;
        }

        const gEl = groupRefs.current[i];
        const pEl = pathRefs.current[i];
        const icEl = iconRefs.current[i];

        const isDragSource = cfg.dragFromIdx === i;
        const clampedW = Math.max(0, Math.min(1, nextW));
        const popPx = isDragSource ? 0 : clampedW * 12;
        const scale = isDragSource ? 0.98 : 1 + clampedW * 0.056;
        const [ox, oy] = polarToCartesian(popPx, i * stepDeg);

        if (gEl) {
          gEl.style.transform = `translate(${ox.toFixed(2)}px, ${oy.toFixed(2)}px) scale(${scale.toFixed(4)})`;
          gEl.style.opacity = isDragSource
            ? "0.45"
            : cfg.dragFromIdx !== null
            ? "1"
            : (1 - 0.14 * anim.curLift + 0.14 * clampedW).toFixed(3);
        }

        if (pEl) {
          const accentRgba = parseColor(cfg.slotAccents[i] || cfg.theme.accent);
          // Smooth 2-stage color ramp: idle -> flanking shoulder lift -> active full glow
          const fillStr =
            clampedW <= 0.45
              ? lerpColor(baseBg, neighborBg, clampedW / 0.45)
              : lerpColor(neighborBg, activeBg, (clampedW - 0.45) / 0.55);

          const strokeStr =
            isDragSource
              ? cfg.slotAccents[i]
              : clampedW <= 0.45
              ? lerpColor(baseStroke, midStroke, clampedW / 0.45)
              : lerpColor(midStroke, accentRgba, (clampedW - 0.45) / 0.55);

          pEl.setAttribute("fill", fillStr);
          pEl.setAttribute("stroke", strokeStr);
          pEl.setAttribute("stroke-width", (1 + clampedW * 1.55).toFixed(2));
        }

        if (icEl) {
          const icScale = 1 + clampedW * 0.11;
          icEl.style.transform = `scale(${icScale.toFixed(4)})`;
        }
      }

      if (pointerRef.current) {
        pointerRef.current.setAttribute(
          "transform",
          `rotate(${anim.curAngle.toFixed(2)})`
        );
        pointerRef.current.style.opacity = Math.max(0, Math.min(1, anim.curLift)).toFixed(3);
      }

      return moving;
    };

    const ensureRafRunning = () => {
      const anim = animRef.current;
      if (anim.rafId !== null) return;
      anim.lastTs = performance.now();
      const step = () => {
        const keepGoing = applyVisualsFromWeights.current(false);
        if (keepGoing) {
          anim.rafId = window.requestAnimationFrame(step);
        } else {
          anim.rafId = null;
        }
      };
      anim.rafId = window.requestAnimationFrame(step);
    };

    useLayoutEffect(() => {
      applyVisualsFromWeights.current(false);
      ensureRafRunning();
    }, [slots, selectedIndex, cursorAngleDeg, slotsCount, themeId, dragFromIdx, dragOverIdx]);

    useEffect(() => {
      return () => {
        if (animRef.current.rafId !== null) {
          window.cancelAnimationFrame(animRef.current.rafId);
          animRef.current.rafId = null;
        }
      };
    }, []);

    useEffect(() => {
      const handlePointerMove = (e: PointerEvent) => {
        const meta = dragMetaRef.current;
        if (!meta) return;

        if (!meta.active) {
          const dist = Math.hypot(e.clientX - meta.startX, e.clientY - meta.startY);
          if (dist < 8) return;
          meta.active = true;
          hoverRef.current.active = false;
          setDragFromIdx(meta.fromIdx);
        }

        const el = document.elementFromPoint(e.clientX, e.clientY);
        const sliceEl = el?.closest("[data-slot-index]") as HTMLElement | null;
        const hitIdx =
          sliceEl && sliceEl.dataset.slotIndex !== undefined
            ? Number(sliceEl.dataset.slotIndex)
            : null;

        if (hitIdx !== meta.overIdx) {
          meta.overIdx = hitIdx;
          setDragOverIdx(hitIdx);
        }
      };

      const handlePointerUp = () => {
        const meta = dragMetaRef.current;
        if (!meta) return;
        dragMetaRef.current = null;

        if (meta.active) {
          suppressNextClickRef.current = true;
          window.setTimeout(() => {
            suppressNextClickRef.current = false;
          }, 0);
          if (meta.overIdx !== null && meta.overIdx !== meta.fromIdx) {
            onSwapRef.current?.(meta.fromIdx, meta.overIdx);
          }
        }

        setDragFromIdx(null);
        setDragOverIdx(null);
      };

      window.addEventListener("pointermove", handlePointerMove);
      window.addEventListener("pointerup", handlePointerUp);
      window.addEventListener("pointercancel", handlePointerUp);
      return () => {
        window.removeEventListener("pointermove", handlePointerMove);
        window.removeEventListener("pointerup", handlePointerUp);
        window.removeEventListener("pointercancel", handlePointerUp);
      };
    }, []);

    const handleSectorPointerDown = (idx: number, e: React.PointerEvent) => {
      if (!interactive || !onSwapSlots || e.button !== 0) return;
      dragMetaRef.current = {
        fromIdx: idx,
        startX: e.clientX,
        startY: e.clientY,
        active: false,
        overIdx: idx,
      };
    };

    const handleSvgMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
      if (!interactive || dragFromIdx !== null || !svgRef.current) return;
      const rect = svgRef.current.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const vx = ((e.clientX - rect.left) / rect.width) * 530 - 265;
      const vy = ((e.clientY - rect.top) / rect.height) * 530 - 265;
      const dist = Math.hypot(vx, vy);
      if (dist >= 72 && dist <= 246) {
        const deg = ((Math.atan2(vx, -vy) * 180) / Math.PI + 360) % 360;
        hoverRef.current = { active: true, angleDeg: deg };
        ensureRafRunning();
      } else if (hoverRef.current.active) {
        hoverRef.current.active = false;
        ensureRafRunning();
      }
    };

    const handleSvgMouseLeave = () => {
      if (hoverRef.current.active) {
        hoverRef.current.active = false;
        ensureRafRunning();
      }
    };

    const rInner = 88;
    const rOuter = 224;
    const rHub = 76;
    const gapPx = slotsCount >= 12 ? 3.5 : 5;

    const isSwapPreview =
      dragFromIdx !== null && dragOverIdx !== null && dragOverIdx !== dragFromIdx;

    const activeSlot =
      selectedIndex !== null && selectedIndex >= 0 && selectedIndex < visibleSlots.length
        ? visibleSlots[selectedIndex]
        : null;

    const activeAccent = activeSlot?.accentColor || theme.accent;

    return (
      <svg
        ref={svgRef}
        width={sizePx}
        height={sizePx}
        viewBox="-265 -265 530 530"
        onMouseMove={interactive ? handleSvgMouseMove : undefined}
        onMouseLeave={interactive ? handleSvgMouseLeave : undefined}
        style={{ overflow: "visible", display: "block" }}
      >
        <defs>
          <radialGradient id={`wheel-vignette-${theme.id}`} cx="50%" cy="50%" r="54%">
            <stop offset="0%" stopColor="rgba(10, 11, 14, 0.72)" />
            <stop offset="76%" stopColor="rgba(10, 11, 14, 0.48)" />
            <stop offset="100%" stopColor="rgba(10, 11, 14, 0)" />
          </radialGradient>

          <filter id="wheel-hub-drop" x="-30%" y="-30%" width="160%" height="160%">
            <feDropShadow dx="0" dy="6" stdDeviation="12" floodColor="#000000" floodOpacity="0.65" />
          </filter>
        </defs>

        {/* Soft smoked glass halo behind sectors */}
        <circle cx={0} cy={0} r={255} fill={`url(#wheel-vignette-${theme.id})`} />

        {/* Quiet cardinal reference marks in Editor preview only */}
        {interactive && (
          <g opacity={0.35}>
            {[0, 90, 180, 270].map((deg) => {
              const [x1, y1] = polarToCartesian(238, deg);
              const [x2, y2] = polarToCartesian(244, deg);
              return (
                <line
                  key={deg}
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke="#8E95A2"
                  strokeWidth={1.5}
                />
              );
            })}
          </g>
        )}

        {/* Radial Sectors */}
        {visibleSlots.map((slot, idx) => {
          const isSelected = selectedIndex === idx;
          const isEmpty = slot.action.type === "none";
          const centerDeg = idx * sliceDeg;
          const pathD = buildSectorPath(rInner, rOuter, centerDeg, sliceDeg, gapPx);
          const [cx, cy] = polarToCartesian(156, centerDeg);
          const iconSize = slotsCount >= 12 ? 26 : 34;

          const initW = animRef.current.weights[idx] ?? 0;
          const [initOx, initOy] = polarToCartesian(initW * 12, centerDeg);
          const initScale = 1 + initW * 0.056;

          return (
            <g
              key={slot.id}
              ref={(el) => {
                groupRefs.current[idx] = el;
              }}
              data-slot-index={idx}
              onPointerDown={
                interactive ? (e) => handleSectorPointerDown(idx, e) : undefined
              }
              onClick={
                interactive && onSelectSlot
                  ? () => {
                      if (suppressNextClickRef.current) {
                        suppressNextClickRef.current = false;
                        return;
                      }
                      onSelectSlot(idx);
                    }
                  : undefined
              }
              style={{
                transform: `translate(${initOx.toFixed(2)}px, ${initOy.toFixed(2)}px) scale(${initScale.toFixed(4)})`,
                transformOrigin: "0px 0px",
                cursor: interactive
                  ? dragFromIdx !== null
                    ? "grabbing"
                    : "pointer"
                  : "default",
              }}
            >
              <path
                ref={(el) => {
                  pathRefs.current[idx] = el;
                }}
                d={pathD}
                fill={theme.sliceBg}
                stroke={theme.sliceBorder}
                strokeWidth={1}
                strokeDasharray={dragFromIdx === idx ? "5 4" : undefined}
              />

              <foreignObject
                x={cx - 48}
                y={cy - 38}
                width={96}
                height={76}
                style={{ pointerEvents: "none", overflow: "visible" }}
              >
                <div
                  style={{
                    width: "100%",
                    height: "100%",
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 6,
                    textAlign: "center",
                  }}
                >
                  <div
                    ref={(el) => {
                      iconRefs.current[idx] = el;
                    }}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      transform: `scale(${(1 + initW * 0.11).toFixed(4)})`,
                    }}
                  >
                    <SlotIconView
                      icon={slot.icon}
                      size={iconSize}
                      color={isSelected ? "#FFFFFF" : isEmpty ? "#676E7B" : "#DDE1E8"}
                    />
                  </div>
                  {slotsCount <= 8 && (
                    <span
                      style={{
                        fontSize: slotsCount <= 6 ? 13.5 : 12.5,
                        fontWeight: isSelected ? 600 : 500,
                        lineHeight: 1.15,
                        color: isSelected
                          ? "#FFFFFF"
                          : isEmpty
                          ? "#676E7B"
                          : "#AEB5C2",
                        maxWidth: 88,
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {slot.label || t.wheel.slotNumbered(idx + 1)}
                    </span>
                  )}
                </div>
              </foreignObject>
            </g>
          );
        })}

        {/* Center Hub */}
        <g filter="url(#wheel-hub-drop)">
          <circle
            cx={0}
            cy={0}
            r={rHub}
            fill={theme.centerBg}
            stroke={activeSlot ? activeAccent : "rgba(255, 255, 255, 0.14)"}
            strokeWidth={activeSlot ? 2 : 1}
          />
        </g>

        {/* Continuous Smooth Directional Pointer on Hub Rim */}
        <g
          ref={pointerRef}
          transform={`rotate(${initialAngle.toFixed(2)})`}
          style={{ opacity: initialLift }}
        >
          <polygon points="0,-85 -6,-74 6,-74" fill={activeAccent} />
        </g>

        {/* Center Hub Info */}
        <foreignObject
          x={-62}
          y={-62}
          width={124}
          height={124}
          style={{ pointerEvents: "none" }}
        >
          <div
            style={{
              width: "100%",
              height: "100%",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              textAlign: "center",
              padding: "6px",
              gap: 3,
            }}
          >
            {isSwapPreview && dragFromIdx !== null && dragOverIdx !== null ? (
              <>
                <ArrowLeftRight size={22} color={theme.accent} strokeWidth={1.85} />
                <div
                  style={{
                    fontSize: 12.5,
                    fontWeight: 600,
                    color: "#F2F3F5",
                    marginTop: 4,
                  }}
                >
                  {t.wheel.releaseToSwap}
                </div>
                <div
                  style={{
                    fontSize: 10.5,
                    color: theme.textMuted,
                    maxWidth: 108,
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {`#${dragFromIdx + 1} ⇄ #${dragOverIdx + 1}`}
                </div>
              </>
            ) : activeSlot ? (
              <>
                <SlotIconView icon={activeSlot.icon} size={25} color={activeAccent} />
                <div
                  style={{
                    fontSize: 13.5,
                    fontWeight: 600,
                    color: "#F2F3F5",
                    lineHeight: 1.2,
                    maxWidth: 108,
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                    marginTop: 3,
                  }}
                >
                  {activeSlot.label || t.wheel.unnamed}
                </div>
                <div
                  style={{
                    fontSize: 10.5,
                    color: theme.textMuted,
                    maxWidth: 108,
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {summarizeAction(activeSlot, t)}
                </div>
              </>
            ) : (
              <>
                <Crosshair size={20} color={theme.accent} strokeWidth={1.75} />
                <div
                  style={{
                    fontSize: 12,
                    fontWeight: 600,
                    color: theme.textPrimary,
                    marginTop: 4,
                  }}
                >
                  {showControlHints ? t.wheel.overlayHintTitle : t.wheel.editorHintTitle}
                </div>
                {showControlHints && (
                  <div
                    style={{
                      fontSize: 10,
                      color: theme.textMuted,
                      lineHeight: 1.25,
                    }}
                  >
                    {t.wheel.overlayHintSub}
                  </div>
                )}
              </>
            )}
          </div>
        </foreignObject>
      </svg>
    );
  }
);
