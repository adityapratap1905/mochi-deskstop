# Mochi Phase 2.5 — Desktop Character Refinement

Date: 2026-12-24  
Environment: Windows 11, Node.js 22.18.0, pnpm 12.30.1, Electron 34.5.8, 125% display scale

## Changes

- Increased the model’s configured scale to `1.55` while keeping the existing reference proportions.
- Added configurable orthographic camera zoom, distance, and safe padding. The camera recomputes its fit on canvas resize, leaving vertical room for the full avatar and idle movement.
- Added `src/main/windowConfig.ts` with a 340×500 DIP default size, minimum dimensions, 28 DIP edge margin, and configurable bottom-right default placement.
- Bounds restoration uses saved x/y with the compact configured size. It clamps the window to the work area of the display nearest the saved position. Display metric/add/remove events clamp the current window again.
- Bounds persistence now stores position only. This avoids accumulating Windows resize-border/DPI rounding into the saved size.
- Kept the transparent BrowserWindow, always-on-top setting, secure preload options, tray, Quiet mode submenu, VRM loader, and animation controllers. The scene still has alpha enabled and a null background. The whole character canvas remains a drag region; no click-through API is used.

## THREE.Clock warning

The warning comes from React Three Fiber 9.8.2, which constructs `new THREE.Clock()` for its Canvas state. The project code does not construct a Clock. Three.js 0.188.0 provides `THREE.Timer`, but the current Fiber Canvas API does not expose a supported way to replace its internal clock. The current npm version is also 9.8.2. I did not monkey-patch Fiber or change dependencies; the warning remains until Fiber replaces its internal Clock.

## Verification

| Check | Result | Evidence / limit |
| --- | --- | --- |
| TypeScript | Passed | `pnpm typecheck` exited 0. |
| Production build | Passed | `pnpm build` exited 0 and emitted main, preload, renderer, and hashed VRM assets. |
| Windows Electron launch | Verified | Launched the actual Electron app with `pnpm dev`; Mochi rendered over the desktop with no visible app panel. |
| Larger character / proportions | Visually checked | Live Windows capture showed the enlarged full model with the existing proportions. The configured scale factor is 1.55. |
| Clipping on resize | Visually checked | Resized the live window to about 301×433 DIP. Hair, hands, and feet remained visible. The camera fit adapts to the shorter viewport. |
| Drag | Windows pointer-event test passed; hand-drag not performed | Sent Windows pointer down/move/up events in a draggable transparent area. The live window moved and the bounds file updated. This was injected input, not a manual mouse gesture. |
| Position persistence | Verified across restart | After moving the app and waiting for the debounce, restarted Electron. The saved DIP position `(484, 56)` was restored; Windows physical bounds were approximately `(605, 70)` at 125% scale. |
| Display resolution change | Not manually tested | Work-area clamping is implemented for display metric/add/remove events, but the monitor resolution was not changed during this run. |
| Idle and blink | Preserved in code | Animation controller and expression controller were not changed. This pass did not independently verify a blink or measure frame rate. |
| Tray, Quiet mode, always-on-top, security | Preserved in code | Existing handlers/settings and BrowserWindow security configuration remain. The tray menu was not manually opened in this pass. |

## Commands run

```powershell
pnpm view @react-three/fiber version
pnpm view @react-three/fiber@latest peerDependencies
$env:ELECTRON_RUN_AS_NODE=$null; pnpm dev
pnpm typecheck
pnpm build
```

The environment variable was cleared for Electron because this shell inherits `ELECTRON_RUN_AS_NODE=1`. No dependencies were upgraded for the Clock warning.
