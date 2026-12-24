# Mochi Phase 1 Verification Report

Date: 2026-12-24  
Environment: Windows 11, Node.js 22.18.0, pnpm 12.30.1, Electron 34.5.8

## Result

The development app launches and the production bundles build. The window was observed live on this Windows desktop. Transparency, frameless styling, always-on-top state, bridge-backed version display, and bounds save/restore were checked. Tray menu actions and pointer-driven drag were not confirmed end to end in this session.

## Verification

| Requirement | Result | Evidence / limit |
| --- | --- | --- |
| Electron launches on Windows 11 | Verified | `pnpm dev` stayed running and created a visible `Mochi` window. The first attempt failed because this shell inherited `ELECTRON_RUN_AS_NODE=1`; clearing it allowed Electron to launch normally. |
| Transparent window | Verified | A live desktop capture showed the editor behind the window through its transparent rounded corners. |
| Frameless window | Verified | The live HWND had no `WS_CAPTION` style; no native title bar or frame was present. |
| Always on top | Verified | The live HWND had `WS_EX_TOPMOST`; source also calls `setAlwaysOnTop(true, 'floating')`. |
| System tray show/hide/quit | Partially verified | A PNG tray resource now loads without a startup error, and source defines Show, Hide, Quit, and double-click handlers. The tray menu was not clicked in this session, so those actions are not reported as behaviorally verified. |
| Drag interactions | Not verified | The CSS marks the shell as draggable and controls as non-draggable. Synthetic pointer input did not move the window, so this needs a manual pointer test on the target desktop. |
| Position persistence after restart | Verified | Moved the window to `(200, 160)` using Windows window APIs; the debounced bounds file recorded `x=200`, `y=160`. After restarting `pnpm dev`, the live HWND restored to `(200, 160)` at `440x560`. |
| Secure preload bridge | Partially verified | TypeScript passes; the visible `v0.1.0` display is populated through `window.mochi.getVersion()`. Preload uses context isolation, sandboxing, and disabled Node integration and exposes only `getVersion`, `hide`, and `show`. Hide/show were not clicked in this session. |
| TypeScript check | Passed | `pnpm typecheck` exited 0. |
| Production build | Passed | `pnpm build` exited 0 and produced main, preload, and renderer outputs under `out/`. |

## Changes made

- Replaced the empty tray image with `resources/mochi-tray.png` and included it in the electron-builder file list. This gives Windows a real tray icon for the existing tray menu.
- Added this report.
- `pnpm install` generated `pnpm-lock.yaml` for reproducible dependency resolution.
- pnpm recorded the approved Electron and esbuild install scripts in `pnpm-workspace.yaml` so a fresh install can set them up.

## Commands executed

Project and validation commands:

```powershell
corepack enable
pnpm --version
pnpm install
pnpm approve-builds electron esbuild
pnpm install
pnpm typecheck
pnpm build
git diff --check
pnpm dev
$env:ELECTRON_RUN_AS_NODE=$null; pnpm dev
```

Environment setup and diagnosis:

```powershell
corepack pnpm --version
npm install --global pnpm
pnpm exec electron --version
```

`corepack enable` failed with `EPERM` while trying to write `C:\Program Files\nodejs\yarn`. `corepack pnpm --version` then failed because the cached pnpm executable was missing. Installing pnpm globally made the requested install/check/build commands available. The initial plain `pnpm dev` reproduced a launch failure because `ELECTRON_RUN_AS_NODE=1` was inherited from the host; clearing that variable for the Electron command fixed the launch without changing project scripts.

## Remaining Windows-specific limitations

- Tray menu actions need a manual verification: open the tray menu, confirm Show restores/focuses the window, Hide removes it from the desktop while the tray remains, and Quit exits the app.
- Dragging needs a manual pointer test; synthetic pointer injection did not move the app window in this session.
- Only the current display and its current scale were available. Multi-monitor restoration and high-DPI/taskbar work-area cases still need checks on the target setup. Bounds are clamped to the primary display work area.
- Bounds are debounced during movement and synchronously saved on normal `before-quit`; abrupt termination can lose the most recent move. Crash recovery was not tested.
- The tray image is a simple placeholder mark. A final branded icon, Windows installer validation, and code signing remain distribution work.

No 3D model integration or AI functionality was started.
