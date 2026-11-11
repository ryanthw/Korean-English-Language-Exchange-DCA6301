# Task 041 — AI Tutor frontend: entry points, tutor home, typed conversation

| | |
|---|---|
| Source | Jira **D6KELE-15** "Build a frontend for the chatbot/user interaction - [Frontend]" (Epic D6KELE-2). Revised in Sprint 2 planning (D6KELE-62, 2026-11-03) |
| Specs | [design/ui-spec.md](../design/ui-spec.md) (`/tutor` routes), [design/user-flows.md](../design/user-flows.md) section 2, [security.md](../security.md) → Notices, [research/tutor-scenarios.md](../research/tutor-scenarios.md) section 1 (persona), [api.md](../api.md) → "New endpoints — AI Tutor" and "AI rate limiting" |
| Branch | `task/041-tutor-frontend` (the API client first, on `task/041a-tutor-api-client`) |
| Plan | [041-tutor-frontend-plan.md](041-tutor-frontend-plan.md) |
| Depends on | D6KELE-12 (task 026, merged). `/end` is D6KELE-32 (PR #38, open): build against the api.md contract |
| Unblocks | D6KELE-63 (summary and vocabulary pages, PR #37), D6KELE-31 (voice UI, draft PR #46) |

## Scope

The Jira description is the scope. In short:

1. `GG/Frontend/src/api/tutor.ts`: typed client for every tutor endpoint. Merged first as its own small PR.
2. Entry points: "AI Tutor" in the main navigation (`AppShell.tsx` via `Layout.tsx`), a dashboard quick link, and `dashboard.tutorEnabled: true` in `GG/Backend/config/game-runtime.json`.
3. `/tutor` (`TutorHome.tsx`): persona, scenario cards by difficulty, Free conversation, history list with Load more and delete (alert-dialog), "Complete your profile" prompt, first-visit privacy notice.
4. `/tutor/:sessionId` (`TutorChat.tsx`): bubbles, inline correction (icon + label) with expandable feedback, vocabulary chips, "+N XP" toast, typing indicator, 1000-character counter, Save history switch, End session, read-only for non-active sessions.
5. Voice slots for D6KELE-31 (props only, no voice behaviour).
6. AI error states: 429 `scope: "user"` / `"service"` and 503, with Retry that keeps the typed text.

**Out of scope:** the summary, history reopen and vocabulary pages (D6KELE-63), the voice module and voice UI (D6KELE-20, D6KELE-31), the backend (D6KELE-8/12/32).

## Acceptance criteria (from the ticket)

1. The sidebar's AI Tutor opens `/tutor` from any page. The dashboard quick link and the "Practice with the AI Tutor" card go there too.
2. A learner can start a scenario or a free session and chat 10+ turns, with corrections inline (icon + label) and expandable feedback.
3. End session goes to `/tutor/:id/summary`. The session appears in history. Reopening an active session continues it.
4. 429 (both scopes) and 503 show clear bilingual messages, nothing typed is lost, Retry works, and Send can't be double-fired.
5. D6KELE-31 can add the mic, speaker and replay controls only through the slots, without editing `TutorChat.tsx` logic.
6. Works in English and Korean at 360 px and is keyboard reachable.
7. `cd GG/Frontend && npm run lint` passes and `npm run verify` adds no new type errors.
