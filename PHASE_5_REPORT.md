# Mochi Phase 5 Report

## Status

Phase 5 is **partially implemented**. The changes in this pass provide Gemini-only active inference, a real secure ElevenLabs TTS path, and desktop mouse pass-through. The full autonomous cognitive, screen awareness, and external action requirements are not complete.

## Implemented

- Active conversation inference routes to Gemini only. Ollama remains an unused adapter; routing no longer falls back to it. The cognitive dashboard reports Gemini model, key availability, requests, failures, and zero local fallbacks.
- Added Windows built-in speech as a free, on-device provider. It selects an installed Hindi voice for Devanagari text, otherwise prefers Indian English and falls back to the Windows default. Replies are played through the Windows speech engine without sending text to a voice API.
- Added ElevenLabs streaming TTS through the Electron main process. The API key is read from `ELEVENLABS_API_KEY` in Mochi's environment and is not exposed to the renderer. The voice ID, supported model, voice settings, enable switch, and autonomous auto-speak preference are stored in Mochi's user data. Renderer playback serializes audio requests. Selecting ElevenLabs does not silently switch providers.
- Voice is disabled by default. The dashboard shows whether the API key is configured and accepts a voice ID. The selected voice must be licensed for the user's account.
- Fixed ElevenLabs payment-required responses (HTTP 402), including the exact free-plan Voice Library restriction. The dashboard loads default and personal/workspace voices through `/v2/voices` and excludes community/library copies from its picker.
- The configured API key was accepted by a read-only voice-list request. The saved voice was absent from both the account's default and personal/workspace API lists; the application had received `paid_plan_required` for that voice. No paid audio generation was sent during verification.
- Electron keeps input enabled only in native shapes sampled from the transparent character canvas and the floating chat bar. Clicks outside the visible character and chat controls pass through to desktop items. Sampling falls back to the character's bounding rectangle if canvas sampling fails.
- The always-visible floating character chat bar has microphone and ElevenLabs speech controls. Microphone input transcribes into its text field; the speaker button toggles spoken replies. It needs a configured key and voice ID to produce audio. Quick Chat also has voice controls.
- Added voice settings validation coverage and corrected the one-shot animation test's expected elapsed time to match its existing 2.1 second JUMPING state duration.
- Voice replies are queued centrally so a typed reply is spoken once; automatic speech remains controlled separately for autonomous responses.

## Still incomplete

- No screen capture, OCR, foreground-app context, Gemini Vision, exclusion list, or persistent screen-awareness indicator has been implemented. Screen awareness is therefore unavailable, not merely disabled.
- Gemini is used for replies, but the deterministic local decision engine still selects cognitive actions. Gemini's structured proposal method is not connected to an approval/action pipeline.
- External action registration/execution, per-action permissions, permission review UI, experience export, and dataset filtering are not implemented. No app or URL actions are executed.
- Actual generated speech, Hinglish quality, audio latency, voice/emotion mapping, and lip synchronization remain unverified. Audio is buffered as a bounded MP3 response before playback. A play-test button is available in the dashboard, but using it consumes account generation quota.
- Windows desktop click-through behavior and icon access were not visually/manual tested in this pass. The dev Electron process launched with the updated preload successfully, but the UI was not operated to verify native character drag or pass-through. Transparent areas and speech bubbles pass clicks through; the character and floating chat bar intercept input.
- The existing `THREE.Clock` deprecation warning remains.

## Verification

Commands run from the repository root:

```powershell
pnpm typecheck
pnpm test
pnpm build
$env:ELECTRON_RUN_AS_NODE = $null; pnpm dev
```

- `pnpm typecheck`: passed.
- `pnpm test`: passed, 3 test files and 18 tests. The first run exposed a stale one-shot timing expectation; after aligning the test with the configured 2.1 second state duration, all tests passed.
- `pnpm build`: passed; Electron main, preload, and renderer bundles were produced.
- `pnpm dev`: launched Electron and built the updated preload. This confirms startup, not visual/manual verification of click-through or voice playback.
- Electron development logs after the hit-testing fix showed a native shape covering about 11.6% of the desktop (character plus chat bar) and mouse-ignore switching on when the cursor left that shape. This confirms the app's routing decisions, but does not prove Windows delivered a physical click to a background app.

## Manual verification still needed

1. With Mochi visible, drag it by the visible character and confirm it moves; click a desktop icon beside the character and confirm the underlying item receives the click. The app-level native shape and cursor routing are verified in logs, but physical input delivery remains unverified because the desktop automation targeted the always-on-top Mochi window while attempting to click the underlying VS Code window.
2. Confirm the floating chat bar accepts typing, microphone input, and speaker toggles, while clicks outside the character and bar pass through.
3. Add `ELEVENLABS_API_KEY` to Mochi's user-data `.env`, enter a licensed voice ID in the Cognitive Dashboard, enable voice, and test short English, Hindi, and Hinglish replies. Confirm expected errors for invalid IDs, missing key, rate limits, and quota failures.
4. Test auto-speak separately and confirm it stays off unless explicitly enabled.

