<div align="center">

# ValorantFlickWheel

**Tactical FPS HUD-styled radial desktop launcher for Windows**  
Powered by Tauri v2 · Rust Win32 Hooks · React · TypeScript

[![Platform](https://img.shields.io/badge/Platform-Windows%2010%20%2F%2011-FF4655?style=flat-square)](#download-exe)
[![Tauri](https://img.shields.io/badge/Tauri-v2-24C8DB?style=flat-square)](https://v2.tauri.app/)
[![Rust](https://img.shields.io/badge/Rust-Win32%20Hooks-DEA584?style=flat-square)](src-tauri/src/hook.rs)
[![License](https://img.shields.io/badge/License-MIT-ECE8E1?style=flat-square)](LICENSE)

**English** · [**繁體中文說明**](README.zh-TW.md)

[**Download Standalone EXE**](#download-exe) · [**Screenshots**](#screenshots) · [**Features**](#features) · [**Usage Tips**](#usage-tips) · [**Build from Source**](#build-from-source)

</div>

> *"Who says you need to buy a **Logitech MX Master 4** just to get a radial wheel?"* — Give **any** mouse or keyboard a zero-bloat tactical Actions Ring for free.

---

<a id="download-exe"></a>

## Download Standalone EXE (No Setup Required)

Want to use **ValorantFlickWheel** right away without installing Node.js or Rust?

1. Go to **[Releases](https://github.com/345MAXU543/ValorantFlickWheel/releases/latest)** (or grab build artifacts from [Actions](https://github.com/345MAXU543/ValorantFlickWheel/actions)).
2. Download **`ValorantFlickWheel.exe`** (portable single-file executable) or the Windows installer (`.msi` / `.exe`).
3. Double-click to launch! When closing the settings window, choose **Minimize to Tray** to keep the launcher running silently in the background.

> **Requirements**: Windows 10 / 11 (64-bit) with Microsoft Edge WebView2 Runtime (pre-installed on Windows 11 and most Windows 10 systems).

---

<a id="screenshots"></a>

## Screenshots

| Wheel Settings | Triggers & Exclusion Shield |
| :---: | :---: |
| ![Wheel Settings](docs/images/wheel-en.png) | ![Triggers and Shield](docs/images/triggers-en.png) |

---

<a id="features"></a>

## Key Features

### 1. Valorant Tactical HUD & Cosine-Wave Wheel Physics
- Configurable **4 / 6 / 8 / 12-sector** radial wheel with multiple color themes and per-slot accent swatches.
- **Continuous Cosine-Wave Elevation**: Smooth `requestAnimationFrame` spring-damped motion lifts and illuminates the active slice alongside its immediate neighbors as your pointer sweeps across the wheel.
- **Direct Drag Interactions**: Click slices to edit, drag sectors to swap positions, or drag any `.exe`, shortcut, or folder from Windows Explorer directly onto a sector to bind it and extract its native icon automatically.

### 2. Dual Wake Channels + Hold-to-Release Flick
Configure both a **Primary Trigger** and a **Secondary Trigger** from 7 modes:
- **Double Middle Click (`middle_double`)** / **Hold Middle Mouse (`middle_hold`)**
- **Mouse Side Button 1 (`xbutton1`)** / **Side Button 2 (`xbutton2`)**
- **Keyboard Hotkey Combo (`hotkey`)** / **Single-Key Hold (`key_hold`)** (e.g. `V`, `F8`, `Backquote`, `CapsLock`) / **Disabled (`disabled`)**

Supports two ergonomic workflows seamlessly:
- **Hold-to-Release Flick**: When opened via **Hold Middle** or **Hold Key**, flick onto any slice and **release the held button/key to execute immediately**. Releasing inside the center deadzone, outside the rim, or over an unassigned slot closes the wheel safely without firing anything.
- **Click-to-Run**: When opened via double-click, side buttons, or hotkey, move the cursor or scroll the wheel to pick a sector, then left-click to run (right-click or `Esc` to cancel).
- Adjustable **Double-Click Interval (150–800 ms)** and **Hold Trigger Delay (120–600 ms)**; short taps replay transparently so normal clicking/typing stays unaffected.

### 3. Six Action Payloads
| Payload | Capabilities |
| :--- | :--- |
| **App / Folder** | Launch `.exe` executables, `.lnk` shortcuts, scripts, or folders with optional launch arguments. |
| **Web URL** | Open any URL in your default browser. |
| **Shortcut** | Synthesize custom Windows key combos (built-in key recorder + common presets). |
| **System** | Volume Up/Down/Mute, Media Play/Pause/Prev/Next, Screenshot, Task Manager, and Lock Screen. |
| **Command** | Run silent background PowerShell commands. |
| **Text Snippet** | Auto-type reusable snippets, emails, addresses, or multi-line replies via **Direct Unicode Typing** or **Clipboard-Preserving Paste** (Ctrl+V while restoring your prior clipboard, ideal for CJK IMEs), with optional auto-**Enter**. |

### 4. Anti-Misfire Exclusion Shield
- **Pause in Fullscreen Apps**: Automatically bypasses triggers when a borderless or exclusive fullscreen window (games, full-screen video) has focus.
- **Excluded Executables (`.EXE`)**: Block triggers for specific foreground apps via manual input, file picker, or a live scan of open windows.
- Toggle **Pause Detection** anytime from the Windows system tray icon context menu.

### 5. Extensible Multi-Language UI (`en` / `zh-TW`)
- Switch between **English** and **繁體中文** instantly from the top-right header selector — updates the UI, native window title, and tray menu without restarting.
- See [CONTRIBUTING.md](CONTRIBUTING.md#adding-a-new-ui-language--新增語系) for adding more languages.

---

<a id="usage-tips"></a>

## Usage Tips

- **Config Location**: `%APPDATA%\com.sideproject.valorantflickwheel\config.json` (legacy *RadialWheel* configurations are migrated automatically on first launch).
- **Custom Icons**: Choose from 56 built-in vector icons (searchable in English and Traditional Chinese), upload custom PNG / SVG / GIF images, or extract icons directly from `.exe` / `.lnk` files.

---

<a id="build-from-source"></a>

## Build from Source

### Prerequisites
- Windows 10 / 11 (x64)
- [Node.js](https://nodejs.org/) v20+
- [Rust Toolchain](https://www.rust-lang.org/tools/install) (MSVC)

### Development
```powershell
npm install
npm run tauri dev
```

### Tests & Production Build
```powershell
# Frontend type check and bundle
npx tsc --noEmit
npm run build

# Backend Rust unit tests
cd src-tauri
cargo test

# Build release executable & Windows installers (output in src-tauri/target/release/)
cd ..
npx tauri build
```

---

## Project Structure

```text
ValorantFlickWheel/
├── src/                        # React + TypeScript UI
│   ├── components/
│   │   ├── FlickWheelSvg.tsx   # Continuous cosine-wave wheel SVG & drag-to-swap
│   │   ├── HudPrimitives.tsx   # Valorant HUD controls, headers & mouse diagram
│   │   └── TriggerExceptionsTab.tsx  # Wake channels, timing sliders & exclusions
│   ├── i18n/                   # Strongly-typed localization dictionaries & provider
│   ├── EditorView.tsx          # Settings window & close confirmation modal
│   └── OverlayView.tsx         # Transparent global wheel overlay & audio feedback
├── src-tauri/src/              # Rust native Windows backend
│   ├── hook.rs                 # Win32 WH_MOUSE_LL / WH_KEYBOARD_LL & hold-release engine
│   ├── win_actions.rs          # Action runner, Unicode/clipboard paste, icon & startup sync
│   ├── config.rs               # Config normalization, persistence & legacy migration
│   └── lib.rs                  # Tauri IPC commands, tray menu & live language sync
├── .github/workflows/          # GitHub Actions CI & automated Windows Release workflow
├── docs/images/                # README screenshots
├── CHANGELOG.md
├── CONTRIBUTING.md
└── LICENSE
```

---

## Contributing & License

Contributions, bug reports, and new translations are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md) and [CHANGELOG.md](CHANGELOG.md).

Released under the [MIT License](LICENSE).
