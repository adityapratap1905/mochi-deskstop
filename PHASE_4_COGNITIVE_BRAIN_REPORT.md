# Mochi Phase 4 — Cognitive Brain Report

## Summary

Added a deterministic, local-first cognitive runtime and a tray-opened dashboard to the existing Electron app. The transparent character window and Mixamo/VRM runtime remain in use. Routine chat can use the local Ollama model; optional detailed requests can route to Gemini when configured.

## Architecture added

### Dependencies

- Runtime: `@google/genai` 3.12.0, `dotenv` 18.0.10, `sql.js` 1.13.0, and `zod` 4.6.7.
- Development: `@types/sql.js` 1.4.11 and `vitest` 5.1.2.
- Existing Three.js, React Three Fiber, VRM, and Electron dependencies were reused.

- `src/main/cognitive/types.ts` defines typed, Zod-validated state, events, goals, memory records, settings, and bounded AI output proposals.
- `InternalStateEngine`, `EmotionEngine`, `MotivationEngine`, `GoalManager`, `DecisionEngine`, `PlanningEngine`, and `ReflectionEngine` implement deterministic state updates, drive scoring, goal selection, decisions, and reflection.
- `BehaviourScheduler` runs one serialized background cycle at a configurable interval.
- `CognitiveStore` stores state, settings, goals, memories, experiences, decisions, permission records, and migration version in SQLite under Electron `userData`.
- `ExperienceLearningEngine` accepts explicitly user-confirmed review records. It does not train or fine-tune a model.
- `PermissionManager` records pending exact-request permissions and denies by default. No external action executors are provided.
- `LocalAIProvider`, `GeminiProvider`, and `IntelligenceRouter` provide local/cloud routing. Provider results are schema validated. The local Ollama request sets `think:false` to return structured output without Qwen reasoning text. The model has no tools or arbitrary execution capability.
- `CognitiveDashboard` is opened from the Mochi tray and exposes cognitive state, drives, provider status, goals, settings, chat, and editable/deletable memories.
- Electron IPC uses a narrow context-isolated preload API. Main-process handlers validate messages, settings, memories, IDs, and event names. Gemini credentials are read in the main process from `GEMINI_API_KEY` in the development `.env` or packaged app userData `.env`.
- Character click, drag, and emotion callbacks feed the cognitive event boundary. Autonomous actions use the existing action bridge.

## Local model setup and provider status

Ollama for Windows is installed at `%LOCALAPPDATA%\Programs\Ollama`. Its model directory is `D:\OllamaModels`, configured with the persistent user environment variable `OLLAMA_MODELS`. Ollama reports version 0.40.25. `qwen3.5:0.8b` (ID `de63045f2975`, 1.3 GB) is now Mochi's default for CPU chat; `qwen3.5:2b` (ID `0689d44085e0`, 2.7 GB) remains installed. The Ollama application is on C:; model files are on D:.

A real POST request to `http://127.0.0.1:11434/api/chat` returned valid structured JSON from the 0.8B model. Warm response time for a short greeting was 2.2 seconds, compared with 9.4 seconds for the 2B model on this machine. Mochi now limits responses to 20 words, caps generation at 64 tokens, uses a 2048-token context, and keeps the model loaded for 24 hours to avoid repeated cold starts. Inference uses Ollama's default CPU path; the integrated AMD Radeon was not enabled. A Gemini key is configured in the app's user-data `.env` file (the value is not recorded here). Ordinary conversation routes to `gemini-3.5-flash-lite`; a real `@google/genai` request with Mochi's JSON schema succeeded and returned a Hinglish greeting.

Ollama documents the Windows model storage setting, and its registry lists the selected model: [Windows documentation](https://github.com/ollama/ollama/blob/main/docs/windows.mdx), [Qwen 3.5 model page](https://registry.ollama.com/library/qwen3.5).

## Security and privacy boundaries

- Memory is local SQLite data, shown in the dashboard, and can be individually deleted.
- Manually entered memories are marked user-confirmed; obvious password/token/API-key text is rejected.
- Episodic memories expire after 180 days; semantic memories have no automatic expiry.
- User chat may be sent to Gemini only when cloud routing is enabled and the classifier selects it. Avoid private content if cloud routing is enabled.
- Permission records are fail-closed and exact-request scoped. Model output has no shell, filesystem, browser, email, or other external action capability.
- No automatic training, fine-tuning, file access, or local command execution is implemented.

## Verification results

| Check | Result |
|---|---|
| `pnpm typecheck` | Passed after the 0.8B default and local prompt optimization. |
| `pnpm test` | Passed: 17 tests across 2 files earlier in Phase 4; not rerun after the response-latency changes. |
| `pnpm build` | Passed after the 0.8B default and local prompt optimization; main, preload, renderer, and VRM asset emitted. |
| Ollama installation | Installed and running on Windows; version 0.40.25. Installer signature verified valid, signed by Ollama Inc. |
| Model download | `qwen3.5:2b` was installed with `ollama pull`; `qwen3.5:0.8b` layers were fetched over IPv4 and SHA256/size checked against the registry manifest. Both appear in `ollama list`. |
| Direct local model inference | Passed for both models. Warm short-greeting timings: 2B 9.4 seconds; 0.8B 2.2 seconds. |
| Windows Electron startup (`pnpm dev`) | Previously launched. Main, preload, renderer, VRM, and all six existing Mixamo clips reported successful startup/load. No cognitive-store startup error appeared; `userData/mochi-brain.sqlite` was created. |
| Dashboard and chat UI | Not visually/end-to-end tested in this pass. |
| Gemini API | Passed using the configured key and `gemini-3.5-flash-lite`; the exact SDK and response-schema path returned a valid JSON greeting. The earlier `gemini-2.5-flash` model returned 404 for this key and was replaced. |
| `git diff --check` | Passed; Git prints standard LF-to-CRLF notices for modified files. |

An existing `THREE.Clock` deprecation warning has appeared from the renderer; it is unrelated to this phase.

## Known limits

- Mochi chat depends on Ollama being reachable at `127.0.0.1:11434`; otherwise the app returns an unavailable response. Gemini requires a user-managed key and internet access.
- This machine is using CPU inference; the smaller 0.8B model is faster but less capable than 2B for complex requests. Detailed/current questions can use Gemini if configured.
- Ordinary chat routes to Gemini while enabled. Mochi's Gemini request timeout is 15 seconds; failures are shown with a shortened provider error.
- The cognitive engine is deterministic and modest. It does not claim consciousness, run an LLM continuously, or learn model weights.
- The permission layer is scaffolding. The dashboard has no approval queue, and no external action executors exist.
- Explicit learning review records are supported by the core class but are not exposed through a feedback UI or training export flow.
- Dashboard layout, tray launch, settings persistence through restart, and the dashboard's real provider request still need a manual Windows interaction pass.
- Background cycles remain subject to Do Not Disturb, quiet hours, cooldown, and the daily limit.

## Exact commands executed

Project validation commands:

```powershell
pnpm typecheck
pnpm test
pnpm build
$env:ELECTRON_RUN_AS_NODE = $null; pnpm dev
git diff --check
```

Ollama setup and model verification (the executable path is expanded because this session's PATH did not include it):

```powershell
winget install --id Ollama.Ollama --exact --silent --accept-package-agreements --accept-source-agreements
curl.exe -fL --retry 2 --continue-at - --output D:\OllamaSetup.exe https://github.com/ollama/ollama/releases/download/v0.40.25/OllamaSetup.exe
Get-AuthenticodeSignature -FilePath D:\OllamaSetup.exe
$env:OLLAMA_MODELS='D:\OllamaModels'; & "$env:LOCALAPPDATA\Programs\Ollama\ollama.exe" pull qwen3.5:2b
$env:OLLAMA_MODELS='D:\OllamaModels'; & "$env:LOCALAPPDATA\Programs\Ollama\ollama.exe" list
```

The 0.8B model was obtained from the official registry manifest and its blobs were downloaded with `curl.exe -4 -fL`; each blob's size and SHA256 were checked before registering the local manifest. Inference checks POSTed to `/api/chat` with `stream:false`, `think:false`, JSON output, `num_ctx:2048`, and `num_predict:64`.

To manually verify the dashboard, start `pnpm dev`, right-click Mochi's tray icon, choose **Cognitive dashboard**, check state/provider status, send a short message, toggle Do Not Disturb/autonomy, and add/delete a memory. This UI pass has not yet been completed. Optional Gemini setup uses `GEMINI_API_KEY` in a main-process `.env`; do not commit that file.

## References

- [Google Gen AI SDK for JavaScript/TypeScript](https://ai.google.dev/gemini-api/docs/libraries)
- [Ollama API](https://github.com/ollama/ollama/blob/main/docs/api.md)
