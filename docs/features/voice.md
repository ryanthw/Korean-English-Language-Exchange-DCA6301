# Feature: Voice Conversation with the AI Tutor

Requirement R-02, Iteration Plan Feature 1. Sources: DDD Table 3 (STT/TTS decision), "Voice Conversation (Planned)", File Use, Security Q6–Q7.

## Decision

Speech-to-text and text-to-speech run **in the browser** with the Web Speech API (`SpeechRecognition` / `SpeechSynthesis`). **The server only ever receives text.** Server-side Whisper (used for after-call transcripts) is **not** used here; it's too slow on shared hosting for the ~5 s target.

## Behavior

- **Voice in (push-to-talk):** the learner holds a mic button. While held, a visible "listening" indicator shows. On release, the final transcript is placed in the input box. The learner reviews/edits it and taps **Send** (no auto-send; team decision 2026-10-11). It's sent with `inputMode: "voice"` and `speechDurationMs`. If the learner edits the text, it's still `voice`. Use recognition language `ko-KR` or `en-US` from the session's `targetLanguage`.
- **Voice out:** when `TutorSession.voiceEnabled` is on, the tutor's `reply.content` is spoken with a voice matching the target language. Provide replay and stop controls.
- **Typing always works.** If the browser lacks `SpeechRecognition` (e.g., Firefox) or permission is denied, hide/disable the mic with an explanation and keep the text input.
- `speechDurationMs` is added to `UserDailyActivity.speakingSeconds` on the server.

## Voice I/O Module (frontend)

`GG/Frontend/src/lib/voice/`. A small, UI-free wrapper so it can be unit-tested and swapped:

```ts
isSttSupported(): boolean
startListening(lang: 'ko-KR' | 'en-US', onInterim: (t: string) => void): void
stopListening(): Promise<{ transcript: string; durationMs: number }>
speak(text: string, lang: 'ko-KR' | 'en-US'): Promise<void>
cancelSpeech(): void
```

## Requirements

| Requirement | Target |
|---|---|
| Send tap (after voice input) → start of spoken reply | **≈ 5 s or less** (DDD Table 2). Measured from Send, because review time is up to the learner |
| Audio stored by LangMatch | **None** |
| HTTPS | Required (browsers block the mic otherwise; dev on `localhost` is allowed) |
| Privacy notice | Before first use: browser speech may be processed by the browser vendor's cloud (security.md) |
| Supported browsers | **Chrome, Edge, Safari** (desktop and mobile) for voice input; TTS where a matching ko-KR/en-US voice exists. Firefox and others: typing only, with an explanation (team decision 2026-10-11) |

## Acceptance

- In Chrome, Edge and Safari (desktop + one phone each for Safari/Chrome), holding the mic and speaking a Korean sentence puts an editable transcript in the input. After tapping Send, the tutor reply is spoken in Korean within ~5 s.
- No request from the browser to our server contains audio during tutor use (verify in DevTools Network).
- In Firefox, the mic control is disabled with an explanation, and typing works.
