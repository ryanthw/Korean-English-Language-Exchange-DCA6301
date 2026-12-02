# Task 032 — Voice: browser support for speech-to-text and text-to-speech (research)

| | |
|---|---|
| Source | Jira **D6KELE-9** "Finalize the Model/API for voice-to-text and text-to-voice - [Design]" (Epic D6KELE-1, Sprint 2). IP F1 US1 AC1–AC6 · DDD Table 3 (STT/TTS decision) |
| Specs | [features/voice.md](../features/voice.md) (Decision, Behavior, Voice I/O Module, Requirements), [security.md](../security.md) → "AI and voice privacy" (Notices), [design/user-flows.md](../design/user-flows.md) section 3 |
| Owner / reviewers | Owner: Daniel Lim. Reviewers: the team (supported browsers and notice copy are team decisions, 2026-10-11); owners of D6KELE-20 (voice module) and D6KELE-31 (voice UI), who code against the findings |
| Branch | `task/032-voice-browser-support` |
| Plan | [032-voice-browser-support-plan.md](032-voice-browser-support-plan.md) |
| Depends on | Nothing. **Do this first in the voice epic (target 2026-11-06).** D6KELE-20 can start from the voice.md interface in parallel |

## Why

The DDD already picked the browser **Web Speech API** (`SpeechRecognition` for speech-to-text, `speechSynthesis` for text-to-speech): the server only ever gets text, with no server-side Whisper or paid speech API. This task checks that choice on the browsers and phones we'll demo on and writes down the browser behavior that D6KELE-20 and D6KELE-31 will code against, so neither has to experiment.

## Scope

**In scope**

1. A **throwaway spike page** (local only, not merged), run on Chrome, Edge and Safari desktop, Safari iOS, Chrome Android, and Firefox (expected: unsupported):
   - **STT:** `SpeechRecognition` vs `webkitSpeechRecognition`; `lang = 'ko-KR'` and `'en-US'`; `interimResults`; with `continuous = false`, how long a silence ends recognition (`onspeechend` / `onend`); permission prompt behavior; the error codes actually seen (`not-allowed`, `no-speech`, `audio-capture`, `network`, `aborted`); `http://localhost` vs HTTPS.
   - **TTS:** is there a `ko-KR` and an `en-US` voice in `speechSynthesis.getVoices()` (async `voiceschanged`)? Which voice sounds most natural (AC4)? iOS needs the first `speak()` inside a user gesture. Do long utterances stop early (the Chrome ~15 s issue)? `cancel()` behavior.
   - **Latency:** end of speech → final transcript (ms), and `speak()` → audio start (ms), against the ≈ 5 s budget from end of speech to the spoken reply (AC6), of which the tutor reply is ≤ 3 s.
   - **Mixed Korean/English** utterances (AC2): what each browser transcribes for 5 mixed sentences.
2. `docs/research/voice-browser-support.md`: a support matrix (STT ko/en, TTS ko/en per browser and device, with versions); measured latencies; every quirk with the workaround D6KELE-20 should implement; the recommended recognition settings and voice-selection rule; an error code → user message table (EN/KO drafts) for D6KELE-31.
3. If a finding contradicts voice.md (e.g. a browser has no Korean voice, or the supported-browser list needs to change), propose the doc change and **raise it with the team**.
4. Check that the mic notice copy in security.md is accurate per browser. The Korean copy review goes through D6KELE-64.

**Out of scope**

- Production code (D6KELE-20, D6KELE-31). Server-side STT/TTS (rejected by the DDD). A paid voice (not allowed: free to operate).

## Acceptance criteria (from the ticket)

1. `voice-browser-support.md` is merged, with pass/fail for STT ko-KR, STT en-US, TTS ko-KR and TTS en-US on every browser and device above.
2. Latencies are reported, with a clear statement of whether ≈ 5 s (AC6) is reachable and what eats the budget.
3. Every quirk has a concrete workaround, and the error-code table exists.
4. Any proposed spec change (supported browsers, notice copy) is posted to the team. voice.md is updated once it's agreed.

**Testing guidelines (ticket):** real devices, not emulators. Record browser and OS versions. The same 5 Korean, 5 English and 5 mixed sentences on every device, spoken by the same person.
