# Local Mixamo animation assets

Place authorized Mixamo FBX animation-only downloads in this folder using these exact names:

| File | Expected action |
| --- | --- |
| `idle.fbx` | Neutral idle loop |
| `walk.fbx` | Walk loop |
| `wave.fbx` | Wave one-shot |
| `sitting.fbx` | Seated loop |
| `dance.fbx` | Dance loop |
| `jump.fbx` | Jump one-shot |
| `Excited.fbx` | Excited one-shot |

Download FBX without skin, using a Mixamo humanoid rig with standard `mixamorig...` bone names. Keep the source files local and confirm the Adobe Mixamo terms for your intended distribution. These files are not included in this repository. Until a file is present, Mochi uses the existing procedural behaviour for that action.

The app serves these files from `/mixamo/` in development and production. The runtime checks against the fixed registry; renderer-provided paths cannot load arbitrary files or remote URLs.
