# Task 033 plan — Voice I/O module and speaking time

Status: **approved by the ticket owner (Daniel Lim), 2026-11-08: all recommendations (D1–D8) as written.** Part 1 (frontend module) implemented on `task/033-voice-module`; part 2 (backend) after PR #31 merges.

Task: [033-voice-module.md](033-voice-module.md) · Jira D6KELE-20

## What the code and research say today (findings)

1. **Nothing voice-related is on `main`.** `src/lib/` has two unrelated helpers; no tutor code is merged (PR #31 backend, #37/#38 tutor pages are open; the chat page D6KELE-15 isn't up yet).
2. **TypeScript's DOM lib has no `SpeechRecognition`** (TS 5.9 ships only `SpeechRecognitionAlternative`/`Result`/`ResultList`). `speechSynthesis` and `SpeechSynthesisUtterance` are typed. So `speech.d.ts` declares the recognition API (and `webkitSpeechRecognition`).
3. **First D6KELE-9 result (Chrome 156, Windows):** with `continuous = false`, Chrome ended Korean recognition at the pause after a comma: "안녕하세요, 만나서 반가워요." came back as "안녕하세요" (twice). English without a long pause came through in full. End of speech → final result was 11–60 ms; first interim ~1.7–1.8 s after start. This contradicts the ticket's expected `continuous: false` (D3).
4. **This PC has voices for both languages** in Chrome: ko-KR Microsoft Heami (local) and Google 한국의 (network); en-US Microsoft David/Mark/Zira (local) and Google US English (network). Voices were available 60 ms after load.
5. **Backend (PR #31):** `tutorService.sendMessage` validates `inputMode: 'text' | 'voice'` and `speechDurationMs` (only for voice, `0..MAX_SPEECH_DURATION_MS`), stores it on the message, and calls `recordActivity(userId, { tutorMessages, tutorSessions, xpEarned, tutorXpEarned }, { transaction, at })`. Adding `speakingSeconds` there is one line; `test/tutor.http.test.js` already has helpers that read `UserDailyActivity`.
6. **No frontend test runner** (`npm run verify` = build + typecheck). Earlier frontend tasks checked pure helpers with a throwaway esbuild script.

## Decisions

| # | Question | Options | Recommendation |
|---|---|---|---|
| D1 | **Backend part waits for PR #31.** How to ship | (a) **Two PRs under D6KELE-20:** the frontend module now (from `main`); a tiny backend PR (`speakingSeconds` + test) branched from `main` once #31 merges. (b) One PR, draft until #31 merges. (c) Ask the #31 owner to include it | **(a)**: D6KELE-31 needs the module soon and shouldn't wait on #31. The backend change is one line + one test; its PR title says "(D6KELE-20, part 2)" |
| D2 | **`vitest`** (team decision per the ticket) | (a) Propose it to the team (Jira comment + PR note) with what it would cover; until agreed, keep pure functions + a throwaway esbuild check script (not committed), as in tasks 018/023. (b) Add it now | **(a)**. If the team agrees during review, I add `vitest` + `src/lib/voice/*.test.ts` in this PR before merge |
| D3 | **Recognition settings** (finding 3) | (a) **`continuous = true` + our own end-of-speech timer:** after speech has started, if no new result arrives for `SILENCE_MS` (default 1500 ms), call `stop()` and fire `onSilence`. `interimResults = true`, `maxAlternatives = 1`. (b) `continuous = false` (the ticket's expectation; the browser decides when speech ended) | **(a)**: (b) cuts Korean sentences at the first pause in Chrome. The settings live in one exported constant, so D6KELE-9's remaining results (Safari, Android) can change them without touching the logic. With (a), "stops talking → auto-send" still works, and the 1.5 s timer counts toward the ≈ 5 s budget (I'll note that in voice.md) |
| D4 | **`durationMs`** ("speech start to end of speech") | (a) From `speechstart` (fallback: first result) to the last result before stop (fallback: `speechend`, then the stop time). (b) From `start()` to `stop()` | **(a)**: measures talking, not the silence wait or the permission prompt. Safari may not fire `speechstart`, hence the fallbacks |
| D5 | **Sentence splitting for long replies** | (a) Split on `. ! ? …` and their full-width forms and newlines, keeping the punctuation; merge pieces under 20 characters into the next; split pieces over 200 characters at the last comma/space. Queue one utterance per piece. (b) One utterance, hope it isn't cut | **(a)**: works for Korean (ends in `요.`/`다.`/`?`) and English; short pieces avoid Chrome's ~15 s cut-off |
| D6 | **Voice selection rule** (until D6KELE-9 confirms) | (a) Voices whose `lang` matches exactly (case-/`_`-insensitive), else the same language prefix (`ko`, `en`); among them prefer names containing `Natural`, `Online`, `Google`, `Premium`, `Enhanced` (more natural on Edge/Chrome/Apple), then `localService`, then the browser default. None → `isTtsSupported(lang)` is false. (b) Always the browser default | **(a)**, as a pure `pickVoice(voices, lang)` so the name list can change with D6KELE-9's ratings |
| D7 | **iOS "unlock"** (Safari speaks only from a user gesture until unlocked) | (a) Add `primeSpeech()` (documented addition): speaks an empty utterance; D6KELE-31 calls it in the mic tap handler, so later replies can play. A no-op elsewhere. (b) Wait for D6KELE-9's iPhone run before adding anything | **(a)**: harmless on other browsers, and without it the first spoken reply on iOS may be silent. If D6KELE-9 shows it isn't needed, it stays a no-op |
| D8 | **Errors and concurrency** | (a) `startListening` while listening restarts cleanly (abort the old session); `stopListening` without a session resolves `{ transcript: '', durationMs: 0 }`; errors arrive as a rejected `stopListening()` with a `VoiceError { code }`, and `onError(cb)` (documented addition) reports errors that happen while listening, so the UI can react before stop. `startListening` cancels speech (one audio direction at a time). (b) Throw from `startListening` | **(a)**: the UI never has to guard against throws, and Firefox just sees `isSttSupported() === false` |

## Files

| File | Change |
|---|---|
| `GG/Frontend/src/lib/voice/speech.d.ts` | **New.** `SpeechRecognition` (+ event, error event) and `webkitSpeechRecognition` types |
| `GG/Frontend/src/lib/voice/voiceUtils.ts` | **New.** Pure: `speechLangFor`, `mapRecognitionError`, `splitSentences`, `pickVoice`, `RECOGNITION_SETTINGS`, `VoiceError` |
| `GG/Frontend/src/lib/voice/recognition.ts` | **New.** `isSttSupported`, `startListening`, `stopListening`, `onSilence`, `onError` |
| `GG/Frontend/src/lib/voice/synthesis.ts` | **New.** `isTtsSupported`, `speak`, `cancelSpeech`, `primeSpeech`, voice loading |
| `GG/Frontend/src/lib/voice/index.ts` | **New.** Public exports only |
| `docs/features/voice.md` | Interface: the additions (`isTtsSupported`, `speechLangFor`, `primeSpeech`, `onError`, `VoiceError`), D3's silence timer and its share of the 5 s budget |
| Backend (part 2 PR, after #31) | `tutorService.js`: `speakingSeconds` for voice messages; `test/tutor.http.test.js`: +4 for 4200 ms, +0 for text |

## Steps and tests

1. `speech.d.ts` + `voiceUtils.ts`; throwaway esbuild check over every pure function (language map, each error code, splitting Korean/English/long/no-punctuation text, voice picking with Windows/Mac/iOS-style voice lists).
2. `recognition.ts`, `synthesis.ts`, `index.ts`.
3. **Manual checklist** with a throwaway harness page (scratchpad; it bundles `src/lib/voice` with esbuild): run by you in Chrome and Edge on this PC and Safari on the Mac; Safari iOS by a teammate (or recorded as pending). Results go on the Jira ticket.
4. `npm run lint`, `npm run verify` (no new type errors). voice.md update. PR (part 1).
5. After #31 merges: part 2 backend PR with the test; `npm run verify && npm run lint` in `GG/Backend`.

## Risks

- **D6KELE-9 isn't finished**, so D3/D6/D7 may change after the Safari and phone runs; they're isolated in `voiceUtils.ts` constants and pure functions to keep that cheap.
- **The 1.5 s silence timer** adds to the ≈ 5 s budget; if the team prefers faster sends, it's one constant (1.0 s risks cutting slow speakers).
- **iOS can't be checked by me**; the iPhone row depends on a teammate.

## Implementation notes (part 2, backend)

- **Shipped in PR #39, not a separate PR (changes D1).** PR #31 merged on 2026-11-09 and the #39 review asked for AC5 before merge, so the backend line went on `task/033-voice-module` (after merging `main` in).
- `tutorService.sendMessage` adds `speakingSeconds: Math.round(speechDurationMs / 1000)` to its existing `recordActivity` call, inside the turn's transaction (so a failed AI call records nothing). Text messages and voice messages without a duration add 0.
- Tests (`test/tutor.http.test.js`): 4200 ms → +4, text → +0, 400 ms / no duration → +0, a failed turn → +0, the 10-minute maximum → +600; the 400 cases now also cover a duration over the maximum, a non-integer and a string.
- **Security:** identity is `req.user.id` from the session and `ownedSession` gives 403/404, as before. No audio, only the number. The duration is browser-reported and can't be checked on the server (no audio by design), so a learner could add up to 600 s per message (at most 50 messages a day). Nothing reads `speakingSeconds` yet; if the dashboard or badges start to, decide whether a plausibility cap is needed.
