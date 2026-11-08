# Task 033 — Voice I/O module and speaking time (frontend lib + backend)

| | |
|---|---|
| Source | Jira **D6KELE-20** "Build the voice layer of the chatbot (Voice I/O module + speaking time) - [Frontend lib/Backend]" (Epic D6KELE-1, Sprint 2). IP F1 US1 AC1–AC4, AC6 |
| Specs | [features/voice.md](../features/voice.md) → "Voice I/O Module (frontend)" and Behavior, [security.md](../security.md) → "No tutor audio", [research/voice-browser-support.md](../research/voice-browser-support.md) (D6KELE-9, in progress on `task/032-voice-browser-support`), [development.md](../development.md) → "Writing tests" |
| Owner / reviewers | Owner: Daniel Lim. Reviewers: the D6KELE-31 owner (voice UI, builds on this), the D6KELE-12 owner (PR #31, `tutorService`) |
| Branch | `task/033-voice-module` |
| Plan | [033-voice-module-plan.md](033-voice-module-plan.md) |
| Depends on | D6KELE-9's findings (start now from the voice.md interface; adjust later). The backend part needs D6KELE-12 (PR #31) merged |

## Why

The Iteration Plan put "text to audio and audio to text" in the backend; the DDD moved it to the **browser** (Web Speech API), and the DDD wins (docs/README.md, Differences #1). So the "voice layer" is a small UI-free frontend module that D6KELE-31 builds the voice UI on, plus one backend gap: recording how long the learner spoke. No audio ever reaches our server.

## Scope

**In scope**

1. `GG/Frontend/src/lib/voice/` (e.g. `index.ts`, `recognition.ts`, `synthesis.ts`, `speech.d.ts`) exporting the voice.md interface: `isSttSupported()`, `startListening(lang, onInterim)`, `stopListening(): Promise<{ transcript, durationMs }>`, `onSilence(cb)`, `speak(text, lang): Promise<void>`, `cancelSpeech()`; plus the documented additions `isTtsSupported(lang)` and `speechLangFor(targetLanguage)` (`'Korean'` → `'ko-KR'`, `'English'` → `'en-US'`), added to voice.md.
2. **Recognition:** the `webkit` prefix; the settings D6KELE-9 recommends; a trimmed final transcript (empty → `''`); `durationMs` from speech start to end of speech; `onSilence` when recognition ends on its own; browser errors mapped to a typed `VoiceError` code: `unsupported`, `permission-denied`, `no-speech`, `audio-capture`, `network`, `aborted`.
3. **Synthesis:** wait for `voiceschanged` and pick a voice with D6KELE-9's rule; one utterance at a time (`cancel` before `speak`); split long replies by sentence so they're spoken in full; `speak` resolves when speech ends or is cancelled; the iOS "unlock on first user gesture" workaround if D6KELE-9 confirms it.
4. **Module rules:** no React, no `t()`, no DOM besides the Web Speech API; no network requests, no audio recording (`MediaRecorder` / `getUserMedia` are not used).
5. **Backend:** `tutorService.sendMessage` (PR #31) adds `speakingSeconds: Math.round(speechDurationMs / 1000)` to its `recordActivity` call for voice messages. The column and counter exist (`dailyActivityService` → `DAILY_ACTIVITY_COUNTERS`).

**Out of scope**

- The mic button, speaker toggle, notices and any other UI (D6KELE-31). The tutor message endpoint (D6KELE-12, already accepts `inputMode` and `speechDurationMs`). The "no spelling feedback for voice" filter (D6KELE-8, in the gateway).

## Tests (from the ticket)

- **Backend:** in `test/tutor.http.test.js`, a voice message with `speechDurationMs: 4200` → `speakingSeconds` +4; a text message → +0.
- **Frontend:** no unit-test runner today. Keep the testable logic (language mapping, error mapping, sentence splitting, voice selection) in pure functions. Adding `vitest` is a **team decision**: propose it, don't add it on your own.
- **Manual checklist** (Chrome desktop and Safari iOS minimum): ko-KR and en-US recognition with interim text; silence fires `onSilence`; denying permission → `permission-denied`; a 4-sentence reply is spoken in full; `cancelSpeech` stops mid-sentence; Firefox → `isSttSupported()` is false and nothing throws. Results recorded on the ticket.

## Acceptance criteria (from the ticket)

1. `src/lib/voice/` exports the voice.md interface (plus the documented additions), with no React/UI imports and no network calls.
2. In Chrome, `startListening('ko-KR', …)` streams interim text, and `stopListening()` returns the transcript and `durationMs`.
3. `speak()` works in ko-KR and en-US where a voice exists. Long replies are spoken in full, and `cancelSpeech()` stops at once.
4. Unsupported browsers degrade without errors.
5. A voice message increments `UserDailyActivity.speakingSeconds`, covered by a test.
6. FE checks (`npm run lint` passes, `npm run verify` adds no new type errors) and BE checks (`npm run verify && npm run lint`, no new warnings). Tests ship in the same commit as the code.
