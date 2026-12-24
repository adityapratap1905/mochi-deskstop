# Mochi Phase 2 — VRM Character Integration

Date: 2026-12-24  
Environment: Windows 11, Node.js 22.18.0, pnpm 12.30.1, Electron 34.5.8

## Result

The supplied VRM loads and renders in the actual Electron desktop window. I captured the Windows app after loading and saw the textured character with a relaxed arm pose. Frame-to-frame character movement was visible. The reviewed captures showed the eyes open, so blinking is implemented in the controller but is not marked visually verified.

The supplied file is named `assets/characters/mochi/mochi_s1.vrm` (the requested `mochi.vrm` filename was not present). The config points to the file that exists.

## Dependencies added

- `three` 0.188.0
- `@react-three/fiber` 9.8.2
- `@react-three/drei` 10.7.9
- `@pixiv/three-vrm` 3.7.0
- `@types/three` 0.188.0

## Components and implementation

- `CharacterScene` creates an orthographic Three.js canvas with alpha enabled, soft ambient light, two directional lights, a camera target, and loading/error status.
- `CharacterLoader` uses `GLTFLoader`, registers `VRMLoaderPlugin`, and requires a VRM instance in the loaded GLTF data.
- `VRMCharacter` scales and grounds the model from its bounds, advances the animation controller and `vrm.update(delta)` each frame, then disposes VRM resources and clears the loader cache when unmounted.
- `CharacterAnimationController` applies subtle breathing/sway and a configured relaxed upper-arm pose. It updates without React state changes per frame.
- `CharacterExpressionController` checks expression availability before setting values and blends expression weights. Automatic blinks are scheduled at varied intervals.
- `characterConfig.ts` keeps the model URL, framing, rest pose, and expression aliases separate from the scene and controller.
- The renderer CSP allows `blob:` only for image and connection sources because GLTFLoader creates blob URLs for embedded VRM textures. Other renderer policies remain in place.

The model metadata reports VRM 1.0, `VRMC_springBone`, and these relevant presets: `neutral`, `blink`, `happy`, `sad`, `relaxed`, and `surprised`. No embedded animation clips were present. State mappings are `IDLE` → `neutral`, `BLINK` → `blink`, `HAPPY` → `happy`, `SAD` → `sad`, `CONFUSED` → `surprised`, and `SLEEPY` → `relaxed`. Missing expressions are skipped safely. Mood states are available through the controller API; no mood selector UI was added.

## Verification

| Check | Result | Evidence / limit |
| --- | --- | --- |
| TypeScript | Passed | `pnpm typecheck` exited 0 after the final source changes. |
| Production build | Passed | `pnpm build` exited 0; output included the renderer bundle and the 18.5 MB hashed VRM asset under `out/renderer/assets/`. |
| Existing automated tests | None defined | The package has no `test` script or test files. |
| Actual Windows Electron load | Verified | Ran `pnpm dev` on Windows 11 and captured the live Mochi window with the character rendered. |
| Textures and alpha scene | Verified visually | The live Electron capture showed the model’s textures and the existing translucent desktop card. Initial CSP texture failures were fixed by allowing local blob URLs. |
| Procedural idle | Observed | Two live captures three seconds apart differed across the character region. This confirms visible frame-to-frame movement, not an animation quality assessment. |
| Blinking | Implemented; visual check inconclusive | The controller maps and pulses the available `blink` preset, but the captures reviewed showed open eyes. |
| Emotional states | Implemented; not visually exercised | Controller mappings are present. No manual state switching test was performed. |
| Loading/error paths | Implemented; failure path not induced | A loading status and React error boundary are present. No missing/corrupt-model test was run. |

## Commands run

```powershell
pnpm add three @react-three/fiber @react-three/drei @pixiv/three-vrm
pnpm add -D @types/three
pnpm typecheck
pnpm build
$env:ELECTRON_RUN_AS_NODE=$null; pnpm dev
```

The `ELECTRON_RUN_AS_NODE` assignment was needed because this Windows shell inherited `ELECTRON_RUN_AS_NODE=1`, which makes the Electron binary run as Node. The VRM itself was not modified.

## Limitations and manual verification

- Trigger or observe an automatic blink in the live window; the captures in this run did not catch the eyelid closed.
- Exercise `HAPPY`, `SAD`, `CONFUSED`, and `SLEEPY` through a future UI or a controller harness and confirm each model-specific expression visually.
- Switch to Settings and back to verify loader-cache disposal and reload on the target setup.
- Drag the transparent window and confirm the canvas remains draggable; tray, position persistence, and always-on-top code paths were not changed in this phase.
- Model metadata says avatar permission is `onlyAuthor`, modification is `prohibited`, and redistribution is `false`. The model is included in this local build output because it was supplied for this app integration. Do not distribute the built app or model until the applicable rights are confirmed.
- The procedural rest pose and expression aliases are specific to this model and may need adjustment for another VRM; those values live in the character config.

No AI, voice, or long-term memory features were added.
