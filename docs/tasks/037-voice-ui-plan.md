# Task 037 plan — Voice interaction UI for the AI Tutor

Status: **approved 2026-11-09 (Daniel Lim), D1–D12 as recommended.**

Jira D6KELE-31. Branch `task/037-voice-ui` from `origin/task/033-voice-module` (7350f5a, PR #39). Number 037 was free on origin (tasks and branches) on 2026-11-09.

## Findings

1. **D6KELE-15 hasn't started** (Brock, To Do). No branch has `TutorChat.tsx`, `TutorComposer.tsx` or `TutorMessageBubble.tsx`. The slot contract is only in its Jira description: `TutorComposer` takes `onSend({ content, inputMode, speechDurationMs? })` and `leadingControls?: ReactNode`; `TutorMessageBubble` takes `actions?: ReactNode` on assistant messages; the chat page exposes `session.targetLanguage`, `session.voiceEnabled` and an `onReply(message)` callback.
2. **`src/api/tutor.ts`** is owned by D6KELE-15. The only copy is a temporary minimum on PR #37 (D6KELE-63) with types `TutorSession` / `TutorMessage` and no `updateSession`.
3. **The voice module** (`src/lib/voice/`, PR #39) gives `isSttSupported`, `isTtsSupported(lang)`, `startListening`, `stopListening → { transcript, durationMs }`, `onSilence`, `onError(VoiceError)`, `speak`, `cancelSpeech`, `primeSpeech`, `speechLangFor`. Recognition ends itself 1.5 s after the last words; `no-speech` after 8 s.
4. **API** (PR #31's api.md): `POST /sessions/:id/messages { content, inputMode: 'voice', speechDurationMs }` → `{ userMessage, reply, newVocabulary, xpEarned }`; `PATCH /sessions/:id { voiceEnabled }` → `{ session }`. Corrections live on the **learner's** message (`correctedText`, `feedback`), so speaking only `reply.content` never reads a correction aloud.
5. **D6KELE-9 findings so far:** in a Chromium shell without Google's speech service (VS Code's browser, Brave), `isSttSupported()` is true but every attempt fails with `network`. D6KELE-9's error-message table isn't written yet.
6. UI building blocks exist: `components/ui/alert-dialog`, `tooltip`, `button`, `toggle`. `useLanguage()` gives `t(en, ko)`.
7. The mic notice copy is in security.md → Notices (Korean pending Dr. Kim's review, via D6KELE-64).

## Decisions

| # | Decision | Options | Recommendation |
|---|---|---|---|
| D1 | Where to start | (a) **Stack on PR #39** and build everything against the slot contract now, mounted in a temporary sandbox page; wire into the slots once D6KELE-15 merges. (b) Branch from `main` with a stub of the voice module. (c) Wait for D6KELE-15 | **(a).** The ticket allows it, and the real module is better than a stub. When #39 merges, this PR is retargeted to `main` |
| D2 | Delivery | (a) **One PR, kept as a draft:** part 1 = components, hook, sandbox; part 2 = wiring into D6KELE-15's slots, removing the sandbox, real end-to-end checks. (b) Two PRs | **(a).** Reviewers see the UI early; nothing half-wired merges |
| D3 | How the voice code saves `voiceEnabled` | (a) **Injected:** `useTutorVoice` takes `saveVoiceEnabled(enabled): Promise<void>`; the wiring passes `(v) => updateSession(id, { voiceEnabled: v })` from `tutor.ts`. (b) Import from `@/api/tutor` directly | **(a).** `tutor.ts` isn't on `main` yet and belongs to D6KELE-15; no file conflicts, and the sandbox can pass a fake |
| D4 | The sandbox | (a) **Temporary dev-only route** `/tutor/voice-sandbox`, registered only when `import.meta.env.DEV`, with a fake tutor that echoes replies after ~1 s. Removed in part 2. (b) Not committed (local only) | **(a)**, so reviewers can try the UI on the branch. It never ships: dev-only, and deleted before the PR leaves draft |
| D5 | Auto-enable `voiceEnabled` on mic use | (a) **Once per session:** on the first mic use in a session whose `voiceEnabled` is false, set it to true and remember that in `localStorage` (`langmatch.tutor.voiceAutoOn.<sessionId>`), so a learner who later mutes isn't unmuted again by the next mic tap. (b) Every mic tap turns it on. (c) Never automatic | **(a).** Follows voice.md ("defaults to true when the learner uses the mic"; "a speaker toggle mutes it") without overriding a mute |
| D6 | Mic notice | (a) **Alert dialog** (`alert-dialog`) on the first mic tap, with the security.md text and "Continue" / "Cancel". "Continue" acknowledges (`localStorage` `langmatch.tutor.micNoticeAck`) and starts listening in the same click, so it's still a user gesture (needed by iOS for `primeSpeech` and the permission prompt). (b) Inline banner | **(a)** |
| D7 | Error messages | (a) **Draft them now** in one pure table `voiceMessages.ts` (error code → EN/KO), revised when D6KELE-9's error table lands; Korean goes to Dr. Kim (D6KELE-64). (b) Wait for D6KELE-9 | **(a).** Drafts below |
| D8 | Disabling the mic | `unsupported` → disabled for good, with a tooltip. `permission-denied` / `audio-capture` → disabled with "allow the microphone in your browser settings, then reload". `network` **twice in a row** → disabled for this page ("Voice input isn't available in this browser") (finding 5). `no-speech` / empty transcript → stays enabled, "Didn't catch that, try again". Typing always works | As listed |
| D9 | What is spoken | Only `reply.content` of **new** replies through `onReply` (not history on load, not the opening line restored from the server). Starting to listen, muting, leaving the page or a newer reply cancels speech | As listed. The opening line of a brand-new session isn't spoken, because the session starts before any mic use (voice not yet on); Replay works on it |
| D10 | Replay / Stop | One `ReplayButton` per tutor bubble: "Replay" speaks that bubble; while that bubble is speaking it becomes "Stop". Hidden when no voice exists for the language | As listed |
| D11 | Latency log | `console.info` in `import.meta.env.DEV` only: speech end → reply received → speech start, in ms. Kept (guarded) for D6KELE-67 | Keep, guarded |
| D12 | Logic tests | Pure logic (state transitions, error → message, auto-enable rule) in plain TS files outside components, for the frontend test runner when the team agrees on it (vitest question on D6KELE-20). Meanwhile, throwaway checks with fakes, like task 033 | As listed |

### Draft messages (D7, EN / KO; Korean pending Dr. Kim's review)

| When | English | Korean (draft) |
|---|---|---|
| Listening | Listening… | 듣고 있어요… |
| Empty transcript / `no-speech` | Didn't catch that, try again. | 잘 듣지 못했어요. 다시 말해 주세요. |
| `unsupported` | Voice input isn't supported in this browser. Try Chrome, Edge or Safari. You can still type. | 이 브라우저에서는 음성 입력을 지원하지 않아요. Chrome, Edge 또는 Safari를 사용해 보세요. 입력은 계속 할 수 있어요. |
| `permission-denied` | Microphone access is blocked. Allow it in your browser's site settings, then reload the page. | 마이크 사용이 차단되어 있어요. 브라우저의 사이트 설정에서 허용한 후 페이지를 새로고침하세요. |
| `audio-capture` | No microphone was found. Check that one is connected. | 마이크를 찾을 수 없어요. 마이크가 연결되어 있는지 확인하세요. |
| `network` (once) | Speech recognition had a connection problem. Try again. | 음성 인식 연결에 문제가 있었어요. 다시 시도해 주세요. |
| `network` (twice) | Voice input isn't available in this browser right now. You can still type. | 지금 이 브라우저에서는 음성 입력을 사용할 수 없어요. 입력은 계속 할 수 있어요. |
| No voice for the language | Spoken replies aren't available for this language in this browser. | 이 브라우저에서는 이 언어로 답변을 들을 수 없어요. |
| Mic button (idle / listening) | Start speaking / Stop and send | 말하기 시작 / 멈추고 보내기 |
| Speaker toggle | Mute spoken replies / Turn on spoken replies | 음성 답변 끄기 / 음성 답변 켜기 |
| Bubble actions | Replay / Stop | 다시 듣기 / 정지 |

## Files

Part 1 (now), under `GG/Frontend/src/app/components/tutor/voice/`:

| File | Purpose |
|---|---|
| `voiceState.ts` | Pure: state type and transitions (`idle`, `listening`, `sending`, `speaking`), the D8 disable rules, the D5 auto-enable rule |
| `voiceMessages.ts` | Pure: error code → `[en, ko]` (D7) |
| `useTutorVoice.ts` | The hook: `useTutorVoice({ sessionId, targetLanguage, voiceEnabled, replyPending, onSend, saveVoiceEnabled })` → state, interim text, notice, `toggleMic`, `onReply(message)`, `replay(message)`, `stop()`, `setMuted`; subscribes to `onSilence`/`onError`; cleanup on unmount (stop listening, cancel speech) |
| `MicButton.tsx` | The mic button, "Listening…" indicator, interim text, inline message; `aria-pressed`, tooltip when disabled |
| `MicNoticeDialog.tsx` | The first-use notice (D6) |
| `SpeakerToggle.tsx` | Mute/unmute (`aria-pressed`), disabled with an explanation when no voice exists |
| `ReplayButton.tsx` | Replay/Stop for one tutor message (D10) |
| `VoiceSandbox.tsx` + a DEV-only route in `routes.tsx` | Temporary (D4), removed in part 2 |

Part 2 (after D6KELE-15 merges): mount `MicButton` in `leadingControls`, `ReplayButton` in `actions`, `SpeakerToggle` in the header slot D6KELE-15 provides (agree its place with Brock), pass `saveVoiceEnabled` via `tutor.ts`'s `updateSession`; delete the sandbox and its route.

No backend files. No new dependencies.

## Verification

- Part 1: `npm run lint` passes; `npm run verify` adds no type errors (baseline 63 on main); throwaway checks of `voiceState.ts` / `voiceMessages.ts` and of the hook with fake speech objects; the sandbox checked in headless Chrome at 360 px in EN and KO (no mic needed for layout, notice, disabled states, Replay/Stop with a real voice).
- **Needs you at a microphone:** the real talk-and-send flow in Chrome and Edge, and Mac Safari/Chrome; Safari iOS and Chrome Android by a teammate over HTTPS.
- Part 2: both servers with a real tutor session (needs a DB and a Gemini key, so a teammate's machine or staging), latency numbers recorded on Jira, DevTools Network check (AC3).

## Risks

- **The slot contract may change** when D6KELE-15 is built. Part 1 keeps everything behind props, so only part 2's wiring would change. I'll share the props with Brock early.
- **PR #39 may change** after its remaining manual checks; this branch takes those changes by merging `task/033-voice-module` in (no rebase, no force-push).
- The draft error copy will change with D6KELE-9 and Dr. Kim's review.

## Implementation notes (part 2)

- **Wired into the seam #49 shipped**, which differs from the slot contract above (PR #46 review): `useTutorVoiceSlots(context)` in `components/tutor/voiceSlots.tsx` now returns the mic (`leadingControls`), the speaker toggle (`headerControls`, next to Save history, settles the D3 question in the 041 plan), Replay/Stop (`bubbleActions`) and `onReply`. Only that hook's body changed; `TutorChat` is untouched.
- `useTutorVoice` takes the `TutorVoiceContext` as is: it sends through `context.send` (resolves `false` on a failed turn; the chat page shows its error banner and Retry, and the hook drops the pending latency sample) and saves the speaker setting itself with `updateSession(id, { voiceEnabled })`, then `context.setVoiceEnabled(...)`. `saveVoiceEnabled` / `onSend` are gone.
- The sandbox and its dev-only route are deleted (D4).
- **Gap (not changed, the context is D6KELE-15's):** the context has no "daily limit reached" or "ending" flag, so the mic stays enabled when the composer is disabled for those. A voice turn then fails with the same 429 banner a typed one would. Raise with Brock if it should be added to `TutorVoiceContext`.
