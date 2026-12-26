# Mochi Phase 3.5 — Mixamo Animation Integration Report

## Existing architecture inspected

Read `PHASE_1_REPORT.md`, `PHASE_2_REPORT.md`, `PHASE_2_5_REPORT.md`, and `PHASE_3_REPORT.md`. The app uses Electron with a secure context-isolated preload, React Three Fiber, Three.js 0.188.0, `@pixiv/three-vrm` 3.7.0, and a local VRM 1.0 model at `assets/characters/mochi/mochi_s1.vrm`. The existing behavior state machine, expression controller, desktop movement, tray, and position persistence remain in place.

The source model contains no authored full-body clips. Six FBX files were already present in the user's Downloads folder and were copied into the local animation asset folder under the registry names. Their Mixamo-style `mixamorig` tracks were parsed successfully; the downloads' account provenance was not independently verified.

## Dependencies and research

- Added `vitest` 5.1.2 as a development dependency for automated tests.
- No new runtime dependency was needed: `FBXLoader` ships with the installed Three.js package.
- Verified installed versions: Three.js 0.188.0, `@pixiv/three-vrm` 3.7.0, React Three Fiber 9.8.2, Electron 34.5.8.
- Reviewed `vrm-mixamo-retarget` 1.0.3 (MIT; peer requirements `three >=0.150.0` and `@pixiv/three-vrm >=2.0.0`). Used the current three-vrm humanoid animation example's retarget approach directly, avoiding another runtime dependency: [three-vrm Mixamo retarget example](https://github.com/pixiv/three-vrm/blob/dev/packages/three-vrm/examples/humanoidAnimation/loadMixamoAnimation.js).
- Adobe's Mixamo FAQ says Mixamo animations may be used royalty-free in personal, commercial, and non-profit projects. The FBXs are gitignored so raw files do not enter source control; a local production build includes them for playback. Check the current Adobe terms for the distribution you intend: [Adobe Mixamo FAQ](https://helpx.adobe.com/creative-cloud/faq/mixamo-faq.html).

## Implementation

- Added `MixamoLoader` using Three.js `FBXLoader`, animation clip validation, FBX intermediate resource disposal, and error handling.
- Added `MixamoRetargeter` with Mixamo-to-VRM humanoid bone mapping, normalized VRM bone track names, source-rest quaternion correction, and hips translation scaling. It reports absent target bones and rejects clips with no mapped tracks.
- Hips translation scale uses the Mixamo hips' local source height and VRM normalized rest-pose hips height. A Windows capture exposed that world-space scaling sent the avatar out of frame; the corrected local-unit conversion passed a dedicated centimeter-scale regression test.
- Added `AnimationManager`: deduplicated asynchronous loads, clip/action caching, loop and one-shot modes, cross-fades, current clip/duration diagnostics, stop and disposal.
- Full-body mixer animation takes priority over procedural bone poses. The expression controller and blink updates continue independently, followed by the existing `vrm.update(delta)` spring-bone update. React StrictMode's development effect replay now defers manager/VRM disposal until a real unmount.
- Added fixed path allowlisting under `/mixamo/`; only six registered local FBX names can be loaded. Vite copies the local folder into the production renderer output. No renderer filesystem API or remote animation URL was added.
- Added development-only clip/state diagnostics; these do not render in the production desktop UI.

## Animation mapping

| Behaviour | Clip | Playback |
|---|---|---|
| `IDLE` | `idle.fbx` | Loop |
| `WALKING` | `walk.fbx` | Loop while walking state is active |
| `WAVING`, `GREETING` | `wave.fbx` | One-shot, then idle |
| `SITTING` | `sitting.fbx` | Loop while sitting state is active |
| `HAPPY` | `dance.fbx` | Loop while happy state is active |
| `JUMPING` | `jump.fbx` | One-shot, then idle |

The tray now offers Walk, Wave, Sit, Dance, Jump, and Greet. Existing procedural behavior remains the fallback when an asset is absent or fails to load.

## Assets

The following local Downloads were copied and renamed for the registry:

- `Idle.fbx` → `idle.fbx`
- `Walking.fbx` → `walk.fbx`
- `Waving.fbx` → `wave.fbx`
- `Sitting.fbx` → `sitting.fbx`
- `Dance.fbx` → `dance.fbx`
- `Jumping.fbx` → `jump.fbx`

All six loaded in the live Electron run, each with 53 retargeted tracks and zero missing mapped bones. The local `.fbx` files are ignored by Git. Add the same six filenames under `assets/animations/mixamo/` on another checkout to enable the clips there; otherwise the documented procedural fallback runs.

## Automated checks

| Check | Result |
|---|---|
| `pnpm install` | Passed; lockfile already current after adding Vitest |
| `pnpm typecheck` | Passed |
| `pnpm test` | Passed: 12 tests in 1 file |
| `pnpm build` | Passed; production bundles emitted and all six FBXs copied to `out/renderer/mixamo/` |
| `git diff --check` | Passed; Git printed normal line-ending conversion notices |

Tests cover registry/path validation, retarget track mapping, missing-bone reporting, local-unit hips scale, clip fallback/validation, state mapping, loop/one-shot classification, duplicate load prevention/cache, cross-fades, disposal, missing-asset fallback, return to idle, stride-derived travel speed, clip playback-rate matching, and walking until destination arrival.

## Windows 11 verification

- Launched the actual Electron application with `$env:ELECTRON_RUN_AS_NODE = $null; pnpm dev`.
- A Windows screen capture showed Mochi's full model rendered over the transparent desktop after the Mixamo idle clip loaded.
- Renderer diagnostics confirmed six loaded clips, 53 mapped tracks per clip, no missing bones, and a hips scale of `0.0085866867` for this VRM/FBX set.
- The live behavior log reported successful `IDLE`, `WALKING`, `WAVING`, `SITTING`, and `HAPPY`/dance clip starts, with timed transitions returning to `IDLE`. Character position changed during autonomous walking and remained within the full desktop bounds. After the walk refinement, the state stays `WALKING` until the desktop destination is reached.
- The actual screenshot captured the character at the bottom display edge; hair and feet were visible in that capture.
- I did not capture a frame during the brief wave or jump action, and did not separately visually review sitting/dance/jump poses. Their asset load and state mapping are verified, but their visual quality is not claimed as passed.
- Blinking, spring-bone motion during each clip, hand dragging during a live clip, and tray clicks were not separately exercised in this pass.

## Performance considerations

Walking uses one `AnimationMixer` update per frame and derives ground travel from the Mixamo cycle duration and displayed stride estimate. Clips and actions are cached, and concurrent duplicate requests share one promise. FBX intermediate scene geometry/materials are disposed after retargeting. The renderer does not set React state per animation frame. The current six local FBXs total about 4.7 MB.

## Known limitations and next steps

- The source model is still named `mochi_s1.vrm`; it was not changed. Mixamo clips play on its normalized VRM humanoid skeleton and do not replace its appearance.
- Walking travel is now derived from the displayed character height and FBX cycle duration, with the walk clip rate adjusted when travel speed is clamped. The gait remains dependent on the supplied FBX and Mochi's proportions. A frame-by-frame visual walk quality review is still needed.
- Files are available in the current local checkout and build but intentionally not committed. Another machine needs the same authorized files in the documented folder.
- The existing React Three Fiber `THREE.Clock` deprecation warning remains; it is unrelated to the FBX animation system.

## Commands executed

```powershell
pnpm view three version
pnpm view @pixiv/three-vrm version
pnpm view vrm-mixamo-retarget version peerDependencies license
pnpm add -D vitest@5.1.2
pnpm install
pnpm typecheck
pnpm test
pnpm build
git diff --check
$env:ELECTRON_RUN_AS_NODE = $null; pnpm dev
```

PowerShell also listed the local FBXs, copied them into the registry folder, and captured the running Electron desktop for visual inspection.
