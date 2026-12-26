# Mochi Desktop — Phase 1 starter

Windows 11 Electron + React + TypeScript starter for the Mochi desktop companion.

## Requirements

- Windows 11
- Node.js LTS
- pnpm (or npm; see below)

## Install

```powershell
corepack enable
pnpm install
```

## Run in development

```powershell
pnpm dev
```

## Type-check and build

```powershell
pnpm typecheck
pnpm build
```

## Create Windows installer

```powershell
pnpm dist:win
```

The NSIS installer is written to `release/`.

## Phase 1 implementation notes

- Transparent, frameless, always-on-top Electron window.
- System tray with show, hide and quit.
- Position persistence in Electron userData.
- Secure preload bridge with context isolation and Node integration disabled.
- React placeholder character and basic settings panel.

The illustrated character is a temporary CSS placeholder, not the final 3D model.
The tray currently uses an empty placeholder icon; replace it with a branded `.ico` before distribution.

## Phase 4 cognitive dashboard

The tray menu includes **Cognitive dashboard**. It shows Mochi's local cognitive state, goals, provider availability, settings, and local memories. The cognitive store lives in Electron's userData folder as `mochi-brain.sqlite`.

The default local provider expects Ollama at `http://127.0.0.1:11434` with model `qwen3.5:0.8b`, selected for lower-latency CPU chat. Mochi does not download models. Optional Gemini routing reads `GEMINI_API_KEY` in the Electron main process from `.env` while developing or the app userData `.env` when packaged. Keep `.env` private; `.env.example` contains only an empty placeholder.

See [PHASE_4_COGNITIVE_BRAIN_REPORT.md](PHASE_4_COGNITIVE_BRAIN_REPORT.md) for tested behavior and current limits.

## Known limitations to address during verification

- Multi-monitor position restoration needs testing on the target Windows setup.
- Windows display scaling and taskbar work-area edge cases need validation.
- Window bounds persistence is debounced; verify graceful shutdown and crash recovery.
- Add an application icon and code signing before public distribution.
- Automated Electron E2E tests have not yet been added.
# mochi-deskstop
