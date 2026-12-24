# Mochi Phase 3 Report — Behaviour and Desktop Movement

## Implementation

- Added `BehaviourStateMachine` with exclusive states `IDLE`, `LOOKING_AROUND`, `HAPPY`, `SAD`, `CONFUSED`, `ANNOYED`, `SLEEPY`, `SLEEPING`, `WAVING`, `WALKING`, and `SITTING`.
- Added `BehaviourScheduler` with a configurable local activity interval and no LLM calls. Autonomous walking selects successive points across the available desktop canvas.
- Added `CharacterInteractionController` entry points for user interaction, character clicks, idle timeout, emotion changes, and requested actions.
- The renderer now owns character movement. The Electron window stays stretched across the virtual desktop while the VRM scene is offset within the transparent canvas. A native window shape tracks the character region so the transparent remainder can pass pointer input through.
- Walk destinations use the full renderer viewport, including the display's bottom edge. The character's feet can reach to 14 CSS pixels above the bottom of the full display canvas, which includes the taskbar strip. This removes the previous work-area-sized movement boundary.
- Character position is stored in Electron user data and restored on launch. Dragging interrupts walking and stores the new character position.
- Added breathing, head and eye movement, blinking, waving, walking, and sitting poses based on normalized VRM bones and their loaded rest pose. Missing bones and expressions are skipped safely.
- Added tray settings for autonomous behaviour, animation intensity, idle frequency, Do Not Disturb, and quiet mode; added immediate walk, wave, look-around, and sit actions.

## Windows verification

| Check | Result |
|---|---|
| `pnpm typecheck` | Passed |
| `pnpm build` | Passed; production main, preload, and renderer bundles produced |
| `git diff --check` | Passed |
| Windows 11 Electron launch | Launched with `ELECTRON_RUN_AS_NODE` cleared |
| Full display bounds | Verified with Win32 `GetWindowRect`: `(0,0)`, `1536×864`; the bottom 48 px missing in the previous live process are now included |
| VRM rendering | The actual Electron app showed the character on the transparent desktop canvas in a Windows screen capture |
| Taskbar reach | Verified in the running Windows app: the full-display window measured `1536×864`, and autonomous movement persisted Mochi at `y=850`, 14 px above the display bottom in the taskbar strip |
| Individual animation poses | Not visually verified state by state |
| Drag, tray actions, restart persistence | Implemented, but not re-tested in this check |

Exact commands executed in this verification pass:

```powershell
$env:ELECTRON_RUN_AS_NODE = $null; pnpm dev
pnpm typecheck
pnpm build
git diff --check
```

Additional Windows inspection used PowerShell `GetWindowRect`, read the app's `character-position.json`, and captured the primary display for visual inspection.

## Limitations

- Procedural walking moves the whole character across the transparent desktop canvas and adds a leg cycle. The current rig has no authored locomotion clips, so foot contact and natural gait are limited.
- The character reached the display bottom/taskbar strip in the Windows app. The taskbar auto-hide/display layering itself was not separately tested.
- Sitting and sleeping are in-place procedural poses. They do not use furniture or floor contact.
- Existing React Three Fiber startup prints a `THREE.Clock` deprecation warning.

