# Feature: Voice Conversation with the AI Tutor

Requirement R-02, Iteration Plan Feature 1. Sources: DDD Table 3 (STT/TTS decision), "Voice Conversation (Planned)", File Use, Security Q6–Q7.

## Decision

Speech-to-text and text-to-speech run **in the browser** with the Web Speech API (`SpeechRecognition` / `SpeechSynthesis`). **The server only ever receives text.** Server-side Whisper (used for after-call transcripts) is **not** used here; it's too slow on shared hosting for the ~5 s target.

## Behavior

- **Voice in (push-to-talk):** the learner holds a mic button. While held, a visible "listening" indicator shows. On release, the final transcript is placed in the input box. The learner can edit it, and it's sent with `inputMode: "voice"` and `speechDurationMs`. Use recognition language `ko-KR` or `en-US` from the session's `targetLanguage`.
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
| End of speech → start of spoken reply | **≈ 5 s or less** (DDD Table 2) |
| Audio stored by LangMatch | **None** |
| HTTPS | Required (browsers block the mic otherwise; dev on `localhost` is allowed) |
| Privacy notice | Before first use: browser speech may be processed by the browser vendor's cloud (security.md) |
| Supported browsers | Chrome, Edge, Safari (STT). TTS where a matching voice exists. `TODO(team)`: confirm the support matrix with the client's users (Korean students' common browsers/phones) |

## Acceptance

- In Chrome on desktop, holding the mic and speaking a Korean sentence produces a transcript, a tutor reply and spoken Korean audio within ~5 s.
- No request from the browser to our server contains audio during tutor use (verify in DevTools Network).
- In Firefox, the mic control is disabled with an explanation, and typing works.
