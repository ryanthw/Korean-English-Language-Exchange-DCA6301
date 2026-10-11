# Feature: Voice Conversation with the AI Tutor

Requirement R-02, Iteration Plan Feature 1 (Voice), User Story 1. Sources: DDD Table 3 (STT/TTS decision), "Voice Conversation (Planned)", File Use, Security Q6–Q7; Iteration Plan Feature 1 acceptance criteria.

> As a language learner, I want to speak to the AI tutor out loud and hear its replies, so that I can practice speaking and listening the way I would in a real conversation. (Iteration Plan)

## Decision

Speech-to-text and text-to-speech run **in the browser** with the Web Speech API (`SpeechRecognition` / `SpeechSynthesis`). **The server only ever receives text.** Server-side Whisper (used for after-call transcripts) is **not** used here; it's too slow on shared hosting for the ~5 s target. (The Iteration Plan listed "implement text to audio and audio to text" as backend work. The DDD moved it to the browser, and the DDD wins.)

## Behavior

- **Voice in (tap to talk, auto-send):** the learner **taps** the mic to start listening (visible "Listening…" indicator + live interim text) and taps again, or simply stops speaking, to finish. The final transcript is **sent automatically** as the learner's message with `inputMode: "voice"` and `speechDurationMs`. It's handled exactly like a typed message (context, corrections, XP). The transcript appears in the chat as the learner's bubble, so they can see what the system heard. (Iteration Plan AC 1, 3; team decision 2026-10-11 to follow the plan, replacing the earlier review-then-send idea.)
- **Recognition language:** `ko-KR` or `en-US` from the session's `targetLanguage`. The Web Speech API recognizes one language per session and can't auto-detect, so mixed Korean/English speech is best-effort: words in the other language may be transcribed phonetically. The tutor is prompted to tolerate this (Iteration Plan AC 2, partially met; see docs/README.md "Differences").
- **Voice out:** every tutor reply is spoken in the target language (ko-KR / en-US) **and** shown as text (Iteration Plan AC 4). `TutorSession.voiceEnabled` defaults to **true** when the learner uses the mic. A speaker toggle mutes it. Replay and stop controls are on each tutor bubble.
- **Corrections in voice mode** appear only as text notes on the learner's bubble. They are never read aloud and never interrupt the spoken reply (Iteration Plan AC 5).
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
onSilence(cb: () => void): void   // fires when recognition ends on its own (learner stopped speaking)
```

## Requirements

| Requirement | Target |
|---|---|
| End of speech → start of spoken reply | **≈ 5 s or less** (DDD Table 2, Iteration Plan AC 6) |
| Audio stored by LangMatch | **None** |
| HTTPS | Required (browsers block the mic otherwise; dev on `localhost` is allowed) |
| Privacy notice | Before first use: browser speech may be processed by the browser vendor's cloud (security.md) |
| Supported browsers | **Chrome, Edge, Safari** (desktop and mobile) for voice input; TTS where a matching ko-KR/en-US voice exists. Firefox and others: typing only, with an explanation (team decision 2026-10-11) |

## Acceptance

- In Chrome, Edge and Safari (desktop + one phone each for Safari/Chrome), tapping the mic and speaking a Korean sentence sends it automatically. The transcript appears as my chat bubble, and the tutor's reply is shown and spoken in Korean within ~5 s of when I stopped speaking.
- A voice message with a grammar mistake gets the same correction note as the typed version. The note isn't read aloud.
- No request from the browser to our server contains audio during tutor use (verify in DevTools Network).
- In Firefox, the mic control is disabled with an explanation, and typing works.
