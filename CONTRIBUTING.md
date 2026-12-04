# Contributing to ValorantFlickWheel

歡迎任何 Issue、建議、翻譯與 Pull Request！  
Contributions, bug reports, feature ideas, and new language translations are very welcome.

## Development Setup / 開發環境

- **OS**: Windows 10 / 11 (uses native `WH_MOUSE_LL` / `WH_KEYBOARD_LL` Win32 hooks)
- **Prerequisites**: [Node.js](https://nodejs.org/) (v20+) and [Rust](https://www.rust-lang.org/tools/install) (stable MSVC toolchain)

```powershell
npm install
npm run tauri dev
```

## Verification / 測試與檢查

```powershell
# TypeScript type check & frontend bundle
npx tsc --noEmit
npm run build

# Rust backend unit tests
cd src-tauri
cargo test
```

## Adding a New UI Language / 新增語系

ValorantFlickWheel uses a strongly-typed translation architecture under `src/i18n/`:

1. Duplicate `src/i18n/locales/en.ts` into a new file named with its BCP-47 tag (e.g. `src/i18n/locales/ja.ts`), implementing `TranslationBundle` (`src/i18n/types.ts`). TypeScript will flag any missing keys at compile time.
2. Register the new locale in `SUPPORTED_LOCALES` and `LOCALE_BUNDLES` inside `src/i18n/index.ts`.
3. Optionally add matching tray/window title strings inside `locale_strings` in `src-tauri/src/lib.rs` and canonicalization rules in `normalize_language` in `src-tauri/src/config.rs`.
4. Submit a Pull Request!
