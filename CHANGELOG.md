# Changelog

All notable changes to **ValorantFlickWheel** will be documented in this file.

## [0.1.0] - 2026-12-04

### Added
- **Valorant Tactical HUD Interface**: Navy-charcoal (`#0F1923`), cream (`#ECE8E1`), and crimson (`#FF4655`) design system with 4/6/8/12-sector wheel layouts, custom themes, per-slot accent colors, drag-to-swap slices, and drag-and-drop `.exe`/file binding.
- **Continuous Cosine-Wave Physics**: Smooth `requestAnimationFrame` spring-damped neighbor elevation and color glow as the cursor sweeps across wheel sectors.
- **Dual Wake Channels + Hold-to-Release Flick**:
  - Supports **Double Middle Click**, **Hold Middle Mouse**, **Mouse Side Button 1 / 2**, **Keyboard Hotkey Combo**, and **Single-Key Hold**.
  - Hold triggers support flick-and-release selection (release over a slice to execute immediately; release inside the center deadzone, outside the rim, or on an unassigned sector to cancel and close cleanly).
  - Adjustable **Double-Click Interval (150–800 ms)** and **Hold Trigger Delay (120–600 ms)**.
- **6 Action Payloads**:
  - App / Shortcut / Folder launcher with automatic Windows `.exe` icon extraction
  - Web URLs, Recorded Shortcuts, Windows System Controls (Volume, Media, Screenshot, Task Manager, Lock Screen), PowerShell Commands
  - Multi-line **Text Snippets** supporting Unicode direct typing or clipboard-preserving Ctrl+V paste (for CJK IME compatibility) + optional auto-Enter
- **Anti-Misfire Exclusion Shield**: Auto-pause wheel triggers during fullscreen apps or per-`.exe` rules (manual entry, file browse, or live running windows picker).
- **Tray Resident & Startup Controls**: Launch on Windows startup (`HKCU\...\Run`), optional `--minimized` boot, tray context menu (Open Settings, Open Wheel, Pause/Resume Detection, Quit), and close confirmation dialog (Minimize to Tray vs Quit).
- **Extensible Localization (`zh-TW` / `en`)**: Instant UI, native window title, and system tray language switching structured under `src/i18n/`.
