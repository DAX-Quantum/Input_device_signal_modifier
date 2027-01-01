# PinMouse Studio

A Windows mouse signal remapper with a **Pinterest-inspired masonry UI**. Intercept, block, or transform signals from **both internal touchpads and external USB/Bluetooth mice**, with **per-application boards** so the exact same mouse button behaves differently in Chrome, VS Code, File Explorer, or any other app.

## Key Features

- **Native Low-Latency Engine (`bin/pinmouse_engine.exe`)**:
  - Compiled C Win32 engine using `WH_MOUSE_LL` (low-level mouse hook) for true signal suppression/remapping and `SendInput` with magic-tag loop protection (`0x50494E4D`).
  - Uses Windows Raw Input (`WM_INPUT` + `RIDEV_INPUTSINK | RIDEV_DEVNOTIFY`) for hot-plug detection and device attribution.
  - Walks the full Windows PnP ancestor tree (`CM_Get_Parent` via `cfgmgr32`) so **internal ACPI / I2C / GlidePoint / ELAN / Synaptics / PS/2 touchpads** are distinguished from **external USB & Bluetooth mice** — plus manual per-device override in the UI.
- **Per-Application Boards (Chrome ≠ VS Code)**:
  - Automatically detects the app under your cursor (or focused window — switchable in Settings).
  - Example default setup:
    - **Google Chrome (`chrome.exe`)**: `X1` → `Ctrl+Shift+T` (Reopen Tab), `X2` → `Ctrl+W` (Close Tab), `Ctrl+Scroll` → Next/Prev Tab.
    - **VS Code (`code.exe`)**: `X1` → `Ctrl+/` (Toggle Comment), `X2` → `F12` (Go to Definition), `Ctrl+Right Click` → `Alt+Left` (Navigate Back).
    - **Global (`*`)**: `Alt+Scroll` → Volume Up/Down, `Ctrl+Shift+Middle` → Screenshot (`Win+Shift+S`), plus a **paused-by-default Left Click → Right Click demo pin**!
- **All Triggers & Actions**:
  - Triggers: `Left Click`, `Right Click`, `Middle Click`, `Double Left Click`, `Side Back (X1)`, `Side Forward (X2)`, `Scroll Up/Down/Left/Right`, plus optional `Ctrl / Shift / Alt / Win` modifiers.
  - Actions: Pass Through, Block Signal, Mouse Click (hold-safe for dragging!), Scroll Wheel, Keyboard Shortcut (with live **Record** button), Type Text (Unicode), Media Controls, Windows System Actions, Open URL, Launch App.
- **Built-In Safety Guardrails**:
  - **Global Emergency Kill Switch**: press **`Ctrl + Alt + Shift + P`** from any app to instantly pause/resume all remapping — even if Left Click is completely disabled.
  - **Self-Protection**: PinMouse Studio bypasses remaps inside its own window by default so you can never lock yourself out of editing rules.
  - **System Tray Icon**: Right-click the red PinMouse tray icon to open the studio, pause/resume, rescan devices, or exit cleanly.
- **Pinterest-Inspired Studio UI**:
  - Slim left icon rail, rounded search pill, horizontal app/device filter chips, variable-height masonry rule pins with hover overlays, 3-tile App Board collages, interactive SVG mouse button picker, Live Signal Monitor, and light/dark/system theme support.

## Quick Start

1. Double-click **`Start-PinMouse.cmd`** (or run `node server.mjs --open`).
2. Edge opens PinMouse Studio in a clean app window (`http://127.0.0.1:47821`).
3. To rebuild the native C engine after edits:
   ```powershell
   powershell -ExecutionPolicy Bypass -File .\build.ps1
   ```

## Files

| Path | Purpose |
|------|---------|
| `engine/pinmouse_engine.c` | Native Win32 hook, Raw Input attribution, PnP device classifier, hotkey & system tray |
| `bin/pinmouse_engine.exe` | Standalone compiled native engine (zero external runtime DLLs) |
| `server.mjs` | Zero-dependency Node.js local API + SSE bridge (`127.0.0.1` only) |
| `public/` | Pinterest-style modern web UI (`index.html`, `styles.css`, `app.js`, `art.js`, `presets.js`) |
| `data/config.json` | Persisted app boards, rules, device overrides, and settings (auto-created on launch) |
| `Start-PinMouse.cmd` | One-click Windows launcher |
| `build.ps1` | Compiles `engine/pinmouse_engine.c` using MSYS2 UCRT64 `gcc` |

## Notes

- **Administrator apps (UIPI)**: Windows prevents non-elevated processes from sending synthetic input (`SendInput`) into elevated (Administrator) windows. To remap signals inside elevated apps, run `Start-PinMouse.cmd` as Administrator.
- **Security**: The local server binds strictly to `127.0.0.1`, checks `Host` and `Origin` headers on API requests, validates `http:`/`https:` URLs before opening, and never writes outside the workspace.
