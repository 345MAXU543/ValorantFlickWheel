<div align="center">

# ValorantFlickWheel

**Tactical FPS HUD-styled radial desktop launcher for Windows**  
以 Valorant 戰術 HUD 視覺打造的 Windows 環形快捷啟動輪盤（Tauri v2 · Rust · React · TypeScript）

[![Platform](https://img.shields.io/badge/Platform-Windows%2010%20%2F%2011-FF4655?style=flat-square)](#download-exe)
[![Tauri](https://img.shields.io/badge/Tauri-v2-24C8DB?style=flat-square)](https://v2.tauri.app/)
[![Rust](https://img.shields.io/badge/Rust-Win32%20Hooks-DEA584?style=flat-square)](src-tauri/src/hook.rs)
[![License](https://img.shields.io/badge/License-MIT-ECE8E1?style=flat-square)](LICENSE)

[**快速下載 EXE（免編譯）**](#download-exe) · [**操作手冊**](#usage-zh) · [**功能亮點**](#features-zh) · [**從原始碼建置**](#build-from-source) · [**English Guide**](#english-overview)

</div>

---

<a id="download-exe"></a>

## 直接下載執行檔 / Download Standalone EXE

如果你只是想直接用這個工具、不想安裝任何開發環境：

1. 前往本專案右側的 **[Releases](https://github.com/345MAXU543/ValorantFlickWheel/releases/latest)**（或 [Actions Workflows](https://github.com/345MAXU543/ValorantFlickWheel/actions) 建置產物）。
2. 下載 **`ValorantFlickWheel.exe`**（單檔免安裝版）或 Windows 安裝程式（`.msi` / `.exe`）。
3. 雙擊執行即可使用！關閉設定視窗時可選擇「**最小化軟體**」留在右下角系統托盤常駐待機。

> **系統需求**：Windows 10 / 11（64-bit）。軟體仰賴系統內建的 Microsoft Edge WebView2（Windows 11 與多數 Windows 10 已預先安裝）。  
> **For Non-Developers**: Grab `ValorantFlickWheel.exe` directly from **[Releases](https://github.com/345MAXU543/ValorantFlickWheel/releases/latest)** — no Node.js or Rust installation required.

---

## 介面預覽 / Screenshots

| 轉盤設定（繁體中文） | 觸發通道與防誤觸例外（繁體中文） |
| :---: | :---: |
| ![Wheel Settings ZH](docs/images/wheel-zh.png) | ![Triggers and Shield ZH](docs/images/triggers-zh.png) |

| Wheel Settings (English) | Triggers & Exclusion Shield (English) |
| :---: | :---: |
| ![Wheel Settings EN](docs/images/wheel-en.png) | ![Triggers and Shield EN](docs/images/triggers-en.png) |

---

<a id="features-zh"></a>

## 核心功能（繁體中文）

### 1. Valorant 戰術 HUD 與餘弦波輪盤物理手感
- 支援 **4 / 6 / 8 / 12 格**扇區配置與多款主題配色，每一格可單獨指定強調色。
- **連續餘弦波扇區升降動畫**：滑鼠移動經過扇區時，目標格位與相鄰兩格會依據角度距離平滑微幅浮起與點亮。
- 設定頁輪盤支援 **直接點選編輯**、**拖曳扇區對調位置**，以及從 Windows 檔案總管**直接拖曳檔案／`.exe`／資料夾到扇區綁定並自動擷取程式圖示**。

### 2. 雙組喚醒通道＋長按放開瞬發（Hold-to-Release Flick）
可自由搭配「**第一組（主要）**」與「**第二組（備用）**」共 7 種觸發模式：
- **雙擊中鍵 (`middle_double`)** / **長按中鍵 (`middle_hold`)**
- **滑鼠側鍵 1 (`xbutton1`)** / **側鍵 2 (`xbutton2`)**
- **鍵盤組合熱鍵 (`hotkey`)** / **單鍵長按 (`key_hold`)**（如 `V`、`F8`、`Backquote`、`CapsLock` 等）/ **停用 (`disabled`)**

兩種使用節奏自由切換：
- **長按瞬發（Hold-to-Release）**：使用「長按中鍵」或「長按按鍵」彈出轉盤後，甩動滑鼠到目標扇區**直接放開按鍵就會立即執行**；若放開時游標在中心圓心、轉盤外圍或未綁定功能的空扇區，則安靜關閉不執行。
- **點擊選取**：使用雙擊／側鍵／組合鍵喚醒後，以滑鼠移動或滾輪切換扇區，左鍵確認執行、右鍵或 `Esc` 取消。
- 內建 **雙擊點擊間隔（150–800 ms）** 與 **長按觸發時間（120–600 ms）** 微調滑桿，短按仍會還原原本的系統點擊／按鍵輸入，不影響日常操作。

### 3. 六大動作類型（Action Payloads）
| 類型 | 說明 |
| :--- | :--- |
| **程式 / 資料夾** | 啟動任意 `.exe`、桌面捷徑 `.lnk`、指令碼或開啟資料夾，支援自訂啟動參數。 |
| **網頁** | 透過預設瀏覽器開啟指定網址。 |
| **快捷鍵** | 模擬任意 Windows 組合鍵（內建錄製器與常見組合範本）。 |
| **系統功能** | 音量加減／靜音、播放暫停、上下首、螢幕截圖、工作管理員、鎖定螢幕。 |
| **指令** | 背景靜默執行 PowerShell 指令。 |
| **常用文字** | 自動輸入預設字詞、Email、地址或多行回覆；可選**直接模擬 Unicode** 或**剪貼簿貼上並自動還原原剪貼簿（完整相容中文輸入法）**，並支援輸入後自動按 `Enter`。 |

### 4. 防誤觸例外盾牌（Exclusion Shield）
- **全螢幕程式自動暫停**：遊玩無邊框或獨佔全螢幕遊戲／看影片時自動放行喚醒鍵。
- **指定程式黑名單（`.exe`）**：支援手動輸入、檔案瀏覽挑選或直接掃描目前開啟中視窗一鍵加入排除清單。
- 也可隨時從右下角系統托盤右鍵快速切換「**暫停偵測**」。

### 5. 多語系即時切換與擴充設計
- 內建 **繁體中文 (`zh-TW`)** 與 **English (`en`)**，於設定頁右上角即時切換，原生視窗標題與托盤右鍵選單會同步更新無須重啟。
- 擴充方式請見 [CONTRIBUTING.md](CONTRIBUTING.md#adding-a-new-ui-language--新增語系)。

---

<a id="usage-zh"></a>

## 使用小撇步

- **設定檔位置**：`%APPDATA%\com.sideproject.valorantflickwheel\config.json`（若先前曾使用舊版 *RadialWheel*，首次啟動會自動無痛遷移舊設定）。
- **圖示客製化**：除了內建 56 款可中／英雙語搜尋的向量圖示，也支援上傳本地 PNG / SVG / GIF 圖片，或從任何 `.exe` / `.lnk` 直接擷取圖示。

---

<a id="build-from-source"></a>

## 從原始碼開發與建置 / Build from Source

### 環境需求
- Windows 10 / 11 (x64)
- [Node.js](https://nodejs.org/) v20+
- [Rust Toolchain](https://www.rust-lang.org/tools/install) (MSVC)

### 開發模式
```powershell
npm install
npm run tauri dev
```

### 測試與打包獨立 EXE
```powershell
# 前端型別檢查與建置
npx tsc --noEmit
npm run build

# 後端 Rust 單元測試
cd src-tauri
cargo test

# 建置 Release 執行檔與安裝包（輸出於 src-tauri/target/release/）
cd ..
npx tauri build
```

---

## 專案架構 / Project Structure

```text
ValorantFlickWheel/
├── src/                        # React + TypeScript 前端介面
│   ├── components/
│   │   ├── FlickWheelSvg.tsx   # 連續餘弦波物理轉盤 SVG 與拖曳對調
│   │   ├── HudPrimitives.tsx   # Valorant HUD 開關、標頭與滑鼠示意圖
│   │   └── TriggerExceptionsTab.tsx  # 觸發通道、靈敏度與例外清單分頁
│   ├── i18n/                   # 強型別多語系字典與 Provider
│   ├── EditorView.tsx          # 設定視窗主頁與關閉確認彈窗
│   └── OverlayView.tsx         # 透明全域疊加轉盤與音效回饋
├── src-tauri/src/              # Rust 原生系統後端
│   ├── hook.rs                 # Win32 WH_MOUSE_LL / WH_KEYBOARD_LL 與長按釋放狀態機
│   ├── win_actions.rs          # 動作執行、Unicode/剪貼簿貼上、圖示擷取、開機登錄檔
│   ├── config.rs               # 設定正規化、儲存與舊版自動遷移
│   └── lib.rs                  # Tauri 指令、系統托盤與即時語系同步
├── .github/workflows/          # GitHub Actions CI 與自動 Release 打包工作流
├── docs/images/                # README 預覽截圖
├── CHANGELOG.md
├── CONTRIBUTING.md
└── LICENSE
```

---

<a id="english-overview"></a>

## English Overview

**ValorantFlickWheel** is a tactical HUD-inspired radial desktop launcher for Windows powered by **Tauri v2**, **Rust Win32 low-level hooks**, and **React / TypeScript**.

- **Zero-dependency usage**: Download `ValorantFlickWheel.exe` directly from [**Releases**](https://github.com/345MAXU543/ValorantFlickWheel/releases/latest) — portable, fast startup, and stays resident in the Windows system tray.
- **Hold-to-Release & Click Modes**: Configure dual triggers combining **Double Middle Click**, **Hold Middle**, **Side Buttons**, **Keyboard Hotkeys**, and **Single-Key Hold**. Holding pops the wheel; flick onto any sector and release to run immediately (or release in the center deadzone / outside / on an empty sector to cancel cleanly).
- **6 Action Payloads**: Apps & Folders (with drag-and-drop + `.exe` icon extraction), Web URLs, Recorded Shortcuts, Windows Media/System Controls, PowerShell Commands, and Multi-line **Text Snippets** (Unicode direct typing or clipboard-preserving paste + optional auto-Enter).
- **Anti-Misfire Shield**: Automatically pause triggers in borderless/exclusive fullscreen games or per-`.exe` rules.
- **Extensible Localization**: Built-in **繁體中文** and **English** with instant runtime switching; see [CONTRIBUTING.md](CONTRIBUTING.md) to add more languages.

## License

Released under the [MIT License](LICENSE).
