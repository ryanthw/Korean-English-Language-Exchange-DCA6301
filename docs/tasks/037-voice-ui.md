# Task 037 — Voice interaction UI for the AI Tutor

| | |
|---|---|
| Source | Jira **D6KELE-31** "Add the voice interaction frontend components - [Frontend]" (Epic D6KELE-1) |
| Specs | [features/voice.md](../features/voice.md) (Behavior, Requirements, Acceptance), [design/user-flows.md](../design/user-flows.md) section 3, [design/ui-spec.md](../design/ui-spec.md) (mic toggles with Enter/Space, 360 px), [security.md](../security.md) → "Notices" ("Before first microphone use") |
| Owner / reviewers | Owner: Daniel Lim. Reviewers: TBD (Brock Stoller for the slot contract) |
| Branch | `task/037-voice-ui`, stacked on `task/033-voice-module` (PR #39) |
| Plan | [037-voice-ui-plan.md](037-voice-ui-plan.md) |
| Depends on | **D6KELE-20** (voice module, PR #39, draft) and **D6KELE-15** (chat page slots + `src/api/tutor.ts`, Brock, not started). The ticket allows starting before they merge: build against the slot contract in a scratch page, then move into the slots |

## Why

The learner can talk to the tutor and hear it reply. This ticket connects D6KELE-20's voice module to D6KELE-15's chat page through the slots D6KELE-15 provides.

## Scope (from the ticket)

New files under `GG/Frontend/src/app/components/tutor/voice/`:

1. **`MicButton.tsx`** (in `TutorComposer`'s `leadingControls` slot): tap to start, tap again or stop talking to finish; Enter/Space; `aria-pressed`; a visible "Listening…" indicator with live interim text. The final transcript is **sent automatically** through `onSend({ content, inputMode: 'voice', speechDurationMs })`, with no review step. An empty transcript sends nothing and shows "Didn't catch that, try again". Disabled while a reply is pending.
2. **First mic use:** the mic notice (security.md copy, EN/KO) before the first `startListening`, acknowledged in `localStorage`; then the browser permission prompt. If `session.voiceEnabled` is false, set it to true with `updateSession`.
3. **Spoken replies:** with voice on, every new tutor reply is spoken in the session's `targetLanguage` (`speechLangFor`) and still shown as text. Corrections and feedback are **never** read aloud. Starting to listen cancels any reply being spoken.
4. **`SpeakerToggle.tsx`:** mute/unmute, saved with `PATCH /api/tutor/sessions/:id { voiceEnabled }`, so it survives a reload.
5. **Replay / Stop** on each tutor bubble (`TutorMessageBubble`'s `actions` slot).
6. **`useTutorVoice.ts`:** the state (idle → listening → sending → speaking) and cleanup on unmount and route change (stop listening, cancel speech).
7. **Unsupported or denied:** in Firefox, without permission, or without a voice for the language, the control is disabled with an explanation, and typing keeps working.
8. **Latency check:** in dev builds only, log end of speech → reply received → speech start (≈ 5 s, AC6). Guard or remove before merge.
9. Every string through `t('English', '한국어')`.

**Out of scope:** the Web Speech wrapper (D6KELE-20), the chat page, composer, bubbles and API client (D6KELE-15: use its slots, don't edit its logic, agree any change with Brock), any backend.

## Acceptance criteria (voice.md → Acceptance)

1. In Chrome, Edge and Safari desktop, Safari iOS and Chrome Android: tapping the mic and speaking a Korean sentence sends it automatically, the transcript appears as my bubble, and the reply is shown and **spoken in Korean within ≈ 5 s** of when I stopped speaking. The same works for an English-target account.
2. A voice message with a grammar mistake shows the same correction note as the typed version, and the note isn't read aloud.
3. In DevTools Network, no request contains audio, and the message request has `inputMode: "voice"` and `speechDurationMs`.
4. In Firefox, or with mic permission denied, the mic is disabled with an explanation, and typing works.
5. The speaker toggle persists across a reload. Replay and Stop work. Leaving the page stops listening and speech.
6. EN and KO UI at 360 px. The mic is keyboard operable.
7. **[FE checks]** `cd GG/Frontend && npm run lint` passes and `npm run verify` adds no new type errors. Run both servers and check the flow in EN and KO at 360 px. Record the latency numbers on the ticket.
