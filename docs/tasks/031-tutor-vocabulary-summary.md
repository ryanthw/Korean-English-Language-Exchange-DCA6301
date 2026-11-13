# Task 031 — AI Tutor: vocabulary, end of session, recap and bonus XP

| | |
|---|---|
| Source | Jira **D6KELE-32** "Add mistake/correction logic to chatbot - [Backend]" (Epic D6KELE-3). Description written for D6KELE-25 (2026-10-29), revised in Sprint 2 planning (D6KELE-62, 2026-11-03) |
| Specs | [features/ai-tutor.md](../features/ai-tutor.md) Behavior 5, 6, 7, 9; [research/tutor-scenarios.md](../research/tutor-scenarios.md) section 5, G3, G7; [api.md](../api.md) → "New endpoints — AI Tutor"; [026-tutor-backend-plan.md](026-tutor-backend-plan.md) D8–D11 |
| Owner / reporter | Owner: Davis Ryan. Reporter: Ryan Walker |
| Branch | `task/031-tutor-vocabulary-summary`, stacked on `task/026-tutor-backend` |
| Plan | [031-tutor-vocabulary-summary-plan.md](031-tutor-vocabulary-summary-plan.md) |
| Depends on | D6KELE-8 (PR #30) and D6KELE-12 (PR #31), both still open |
| Unblocks | D6KELE-63 (summary, history reopen and vocabulary pages) |

## Why

Turn what the tutor reports into what the learner keeps: the vocabulary list, mastery, the end-of-session recap and the session bonus XP.

## Scope

**Already done elsewhere (don't redo):** storing and returning `correctedText` and `feedback[]` (D6KELE-12); dropping `spelling` feedback for voice messages (D6KELE-8); the tables, `tutorLimits.checkAiAllowance`, the XP helpers and the bonus config keys (D6KELE-12).

**In scope**

1. **Vocabulary**, in `tutorService.sendMessage`'s existing transaction:
   - upsert each `newVocabulary[]` item into `TutorVocabulary` by (`userId`, `term`, `language`): `timesSeen++`, `lastSeenAt`, `sessionId` = the session where it was first seen;
   - set `mastered = true` for terms in the gateway's `usedVocabulary[]` (G3 (a)), only if the user already has that term;
   - `GET /api/tutor/vocabulary?mastered=true|false`: caller's rows only, shaped as in api.md.
2. **End session:** `POST /api/tutor/sessions/:id/end`:
   - owner only; 409 `SESSION_NOT_ACTIVE` if it has already ended;
   - 0 learner messages → `status = abandoned`, `summary = null`, no AI call (G7 (a));
   - otherwise build the recap per tutor-scenarios.md section 5. Words and counts come from the DB, and **one** `generateSessionSummary` call writes the mistakes and tips. Skip the call when there's no feedback;
   - the call counts as one "other" AI call: `checkAiAllowance(userId, 'other')` first, then `aiOtherCalls: 1`;
   - bonus XP: `tutorSessionBonusXp` (10) when the learner sent ≥ `tutorSessionBonusMinMessages` (5) messages, capped by the remaining `tutorDailyXpCap`, using the same locked-account XP helper as `sendMessage`;
   - `saveHistory = false` → delete the session's `TutorMessage` rows, keep `messageCount` and `xpEarned`;
   - `status = completed`, `endedAt`, `summary` (JSON), all in one transaction after the AI call.
3. **Docs:** api.md `/end` response and the vocabulary item shape, if they differ from what's written.

**Out of scope:** the gateway (D6KELE-8); the session/message endpoints and the limiter (D6KELE-12); speaking time (D6KELE-20); limits on the v5 assistant/translator (D6KELE-65); UI (D6KELE-15, D6KELE-63).

## Acceptance criteria (from the ticket)

1. The same term seen twice → one row with `timesSeen = 2`. A term reported in `usedVocabulary` on a later turn → `mastered = true`.
2. `/end` returns the recap in the section 5 format (new words with translations, common mistakes, 1–2 tips) with **at most one** gateway call. An empty session makes no call and is `abandoned`. A second `/end` → 409.
3. Bonus: 5 messages → +10 XP (within the daily cap); 4 messages → no bonus; cap reached → bonus trimmed.
4. With `saveHistory=false`, no `TutorMessage` rows remain after `/end`, and the counts are kept.
5. `GET /vocabulary` returns only the caller's rows, and the filter works. Logged out → 401. Another user's `/end` → 403.
6. ~~The 21st "other" AI call of the day makes `/end` return 429 `RATE_LIMITED`.~~ **Changed in the PR #38 review (Davis, 2026-11-12):** at the limit `/end` makes no AI call and still completes the session, with the fixed tip and no `commonMistakes`, so the learner isn't stuck until the next day. The ticket's AC should be updated to match.
7. BE checks: `cd GG/Backend && npm run verify && npm run lint` pass with no new warnings. Tests in `GG/Backend/test/` ship in the same commit as the code.

**Testing guidelines (from the ticket):** extend `test/tutor.http.test.js` with the gateway stubbed (`t.mock.method(llmGateway, 'generateSessionSummary')`). Assert the call count for the empty and no-feedback cases. DB cases run when `DB_HOST` is set.
