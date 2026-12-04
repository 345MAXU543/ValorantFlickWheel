<div align="center">

# ValorantFlickWheel

**以 Valorant 戰術 HUD 視覺打造的 Windows 環形快捷啟動輪盤**  
基於 Tauri v2 · Rust Win32 Hooks · React · TypeScript 建構

[**English README**](README.md) · **繁體中文說明**

[**直接下載 EXE（免安裝）**](#download-exe) · [**介面預覽**](#screenshots) · [**核心功能**](#features) · [**使用小撇步**](#usage-tips) · [**從原始碼建置**](#build-from-source)

</div>

> **「誰說一定要買 Logitech MX Master 4 才能擁有轉盤功能？」** —— 不用花大錢換滑鼠、也不用裝肥大的原廠驅動，手邊任何滑鼠或鍵盤都能直接開轉！

---

<a id="download-exe"></a>

## 直接下載執行檔（免安裝開發環境）

如果你只是想直接用這個工具，不需要安裝任何程式語言或開發工具：

1. 前往 **[Releases](https://github.com/345MAXU543/ValorantFlickWheel/releases/latest)**（或 [Actions Workflows](https://github.com/345MAXU543/ValorantFlickWheel/actions) 建置產物）。
2. 下載 **`ValorantFlickWheel.exe`**（單檔免安裝版）或 Windows 安裝程式（`.msi` / `.exe`）。
3. 雙擊執行即可使用！關閉設定視窗時可選擇「**最小化軟體**」留在右下角系統托盤背景待機。

> **系統需求**：Windows 10 / 11（64-bit）。本軟體使用 Windows 內建的 Microsoft Edge WebView2（Windows 11 與多數新版 Windows 10 皆已內建）。

---

<a id="screenshots"></a>

## 介面預覽

| 轉盤設定 | 觸發通道與防誤觸例外 |
| :---: | :---: |
| ![轉盤設定頁面](docs/images/wheel-zh.png) | ![觸發與例外設定頁面](docs/images/triggers-zh.png) |

---

<a id="features"></a>

## 核心功能

### 1. Valorant 戰術 HUD 與餘弦波輪盤物理手感
- 支援 **4 / 6 / 8 / 12 格**扇區配置與多款主題配色，每一格可單獨指定強調色。
- **連續餘弦波扇區升降動畫**：滑鼠移動經過扇區時，目標格位與相鄰兩格會依據角度距離平滑微幅浮起與點亮。
- **直覺拖曳互動**：設定頁輪盤支援**點選編輯**、**拖曳扇區對調位置**，以及直接從 Windows 檔案總管**拖曳 `.exe`／捷徑／資料夾到扇區綁定並自動擷取程式圖示**。

### 2. 雙組喚醒通道＋長按放開瞬發（Hold-to-Release Flick）
可自由搭配「**第一組（主要）**」與「**第二組（備用）**」共 7 種觸發模式：
- **雙擊中鍵 (`middle_double`)** / **長按中鍵 (`middle_hold`)**
- **滑鼠側鍵 1 (`xbutton1`)** / **側鍵 2 (`xbutton2`)**
- **鍵盤組合熱鍵 (`hotkey`)** / **單鍵長按 (`key_hold`)**（如 `V`、`F8`、`Backquote`、`CapsLock` 等）/ **停用 (`disabled`)**

兩種操作節奏自由切換：
- **長按瞬發（Hold-to-Release）**：使用「長按中鍵」或「長按按鍵」彈出轉盤後，甩動滑鼠到目標扇區**直接放開按鍵就會立即執行**；若放開時游標停在中心死區、轉盤外圍或未綁定功能的空扇區，則安靜關閉不執行。
- **點擊選取**：使用雙擊／側鍵／組合鍵喚醒後，以滑鼠移動或滾輪切換扇區，左鍵確認執行、右鍵或 `Esc` 取消。
- 內建 **雙擊點擊間隔（150–800 ms）** 與 **長按觸發時間（120–600 ms）** 微調滑桿，短按仍會完整還原原本的系統點擊／按鍵輸入，不影響日常操作。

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
- **指定程式黑名單（`.exe`）**：支援手動輸入、檔案瀏覽挑選，或掃描目前開啟中視窗一鍵加入排除清單。
- 也可隨時從右下角系統托盤右鍵快速切換「**暫停偵測**」。

### 5. 多語系即時切換與擴充設計
- 內建 **繁體中文 (`zh-TW`)** 與 **English (`en`)**，於設定頁右上角即時切換，原生視窗標題與托盤右鍵選單會同步更新無須重啟。
- 新增其他語言教學請參考 [CONTRIBUTING.md](CONTRIBUTING.md#adding-a-new-ui-language--新增語系)。

---

<a id="usage-tips"></a>

## 使用小撇步

- **設定檔位置**：`%APPDATA%\com.sideproject.valorantflickwheel\config.json`（若先前曾使用舊版 *RadialWheel*，首次啟動會自動遷移舊設定）。
- **圖示客製化**：除了內建 56 款可中／英雙語搜尋的向量圖示，也支援上傳本地 PNG / SVG / GIF 圖片，或從任何 `.exe` / `.lnk` 直接擷取圖示。

---

<a id="build-from-source"></a>

## 從原始碼開發與建置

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

## 授權與貢獻

歡迎至 [CONTRIBUTING.md](CONTRIBUTING.md) 查看協作方式與 [CHANGELOG.md](CHANGELOG.md) 更新紀錄。  
本專案採用 [MIT License](LICENSE) 開源授權。
