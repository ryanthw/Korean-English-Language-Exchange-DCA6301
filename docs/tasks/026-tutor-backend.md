# Task 026 — AI Tutor backend: tables, scenarios, sessions, messages, limits

| | |
|---|---|
| Source | Jira **D6KELE-12** "Do the backend work for chatbot routing/interaction - [Backend/Data]" (Epic D6KELE-2). Description written for D6KELE-25 (2026-10-29) |
| Specs | [features/ai-tutor.md](../features/ai-tutor.md), [api.md](../api.md) → "New endpoints — AI Tutor" and "AI rate limiting", [data-model.md](../data-model.md) → Tutor tables, [research/tutor-scenarios.md](../research/tutor-scenarios.md) (D6KELE-29), [research/llm-options.md](../research/llm-options.md) (D6KELE-25), [security.md](../security.md) |
| Owner / reviewers | Owner: Davis Ryan. Reviewers: Ryan Walker, Brock Stoller |
| Branch | `task/026-tutor-backend` |
| Plan | [026-tutor-backend-plan.md](026-tutor-backend-plan.md) |
| Depends on | D6KELE-8 (LLM Gateway, PR #30, open). D6KELE-29 (seed content, merged). Open questions G2, G4, G11, G12 in tutor-scenarios.md |
| Unblocks | D6KELE-32 (corrections, vocabulary, `/end`), D6KELE-15 (tutor frontend), D6KELE-20 (voice backend) |

## Why

The tutor needs its tables, its scenario catalog, and the endpoints that start a session and exchange messages. It also needs the per-user AI limits that keep one learner from using up the shared Gemini quota. Every model call goes through the D6KELE-8 gateway.

## Scope

**In scope**

1. **Migrations, models and `schema.mysql.sql`** for `TutorScenario`, `TutorSession`, `TutorMessage` and `TutorVocabulary` (data-model.md), plus `contextSummary` on `TutorSession` if G4 (a) is agreed. Every migration has a working `down`.
2. **Scenario seed:** the 14 rows from tutor-scenarios.md section 3. Free-conversation prompts are server constants (G2).
3. **Routes, controller and `tutorService`:**
   - `GET /scenarios`, `POST /sessions`, `GET /sessions`, `GET /sessions/:id`, `POST /sessions/:id/messages`, `PATCH /sessions/:id`, `DELETE /sessions/:id`, as in api.md.
   - Identity comes only from `req.user.id`. 403 on someone else's session.
   - `systemPrompt` and `contextSummary` never appear in a response.
4. **Message flow:**
   - build `history` (the last 12 turns), and pass `summarizeOlder` when the oldest turn leaves the window (G11 (a));
   - call `generateTutorTurn`;
   - store both messages, `tokenCount`, the cached counts and XP in **one transaction**. XP values come from `game-runtime.json`.
5. **Per-user AI limiter** (api.md):
   - 50 tutor messages and 20 other calls per user per local day, with the counters in MySQL;
   - 429 `RATE_LIMITED` with `retryAfterSeconds`;
   - applied to the tutor endpoints that call the gateway (start, message, end).
   - Gemini's own 429 is passed through (`scope` per D1 of llm-options.md).
6. **`UserDailyActivity`:** increment `tutorMessages` and `tutorSessions`.

**Out of scope:** the gateway and model setup (D6KELE-8); saving feedback and vocabulary, `/end` and the summary, the vocabulary endpoint (D6KELE-32); the frontend (D6KELE-15).

## Acceptance criteria (from the ticket)

1. Logged out → 401. Another user's session → 403. The scenario list matches the caller's target language and has no `systemPrompt`.
2. A learner can start a scenario or a free session and exchange ≥ 10 turns. A test with a stubbed gateway checks that turn 13 sends 12 turns plus the summary.
3. The 51st tutor message of a local day → 429 `RATE_LIMITED`. The counters survive a restart (MySQL).
4. Migrations apply on a freshly bootstrapped DB, and `down` works.
5. BE checks: `cd GG/Backend && npm run verify && npm run lint` pass with no new warnings. The tests ship in the same commit as the code. New migrations run on a freshly bootstrapped DB and `down` works.
