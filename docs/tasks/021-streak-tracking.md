# Task 021 — Streak tracking and chat/call activity (backend)

| | |
|---|---|
| Source | Jira **D6KELE-21** "Implement streak tracking logic - Backend" (Epic D6KELE-4, Sprint 1). Iteration Plan Feature 3 US1 AC4. Task 003 plan D1 (this ticket owns the chat and call writers) and D6 (activity sources). Description written for D6KELE-43 (2026-10-23) |
| Specs | [features/home-dashboard.md](../features/home-dashboard.md) → Widgets (Streak), Rules (Streak, `UserDailyActivity` writers, Activity), "Integration contract (Sprint 1)" (`Streak`, `getStreak(userId, { at })`, Stubs), [data-model.md](../data-model.md) (`UserDailyActivity`), [development.md](../development.md) → "Writing tests" |
| Owner / reviewers | Owner: Daniel Lim. Reviewers: Ryan Walker (task 003 owns `UserDailyActivity` / `recordActivity`), Davis Ryan (D6KELE-19 `getSummary`; D6KELE-44 reads `callsCompleted`) |
| Branch | `task/021-streak-tracking` |
| Plan | [021-streak-tracking-plan.md](021-streak-tracking-plan.md) |
| Depends on | Task 003 / PR #4 (merged): `UserDailyActivity`, `dailyActivityService.recordActivity`, `localDate.js`. D6KELE-19 (merged): `getSummary` and its `streak` stub, which this task replaces |

## Why

The dashboard's Streak card (D6KELE-11, merged) and the "keep your streak" recommendation (D6KELE-47, merged) both read `summary.streak`, which is still the empty stub `{ days: 0, practicedToday: false }`. And chatting and calling, two of the four streak activities, aren't recorded in `UserDailyActivity` yet, so the social stats card's "calls this week" and the trend chart's activities miss them too.

## Scope

**In scope**

1. **`src/Service/streakService.js`** (new) → `getStreak(userId, { at })` → `{ days, practicedToday }`:
   - Practice day = a `UserDailyActivity` row with `gamesCompleted + tutorSessions + callsCompleted + chatMessages + tutorMessages > 0`.
   - `days` = consecutive local dates ending **today, or yesterday if not yet practiced today**. Dates in `UserProfile.default_time_zone` (UTC if unset) via `localDate.js`.
   - Fixed queries: the user's zone + one ranged read of recent rows. Pure helper `computeStreak(dates, today)` for unit tests.
2. **Writers** via `dailyActivityService.recordActivity`:
   - Chat: `{ chatMessages: 1 }` for the sender when a message is created (`messageService.js`; reached from `POST /api/v1/messages` and legacy `POST /Message`, both guarded to the session sender).
   - Calls: `{ callsCompleted: 1 }` for **both** users when a call connects (`callInviteRoutes.js` accept). Meeting calls: see the plan (D1). `callMinutes` stays 0: there's no reliable call-end event.
3. **Replace the `streak` stub** in `dashboardService.SECTION_LOADERS` with `getStreak`.
4. Tests in `GG/Backend/test/` with each step.

**Out of scope**

- Tutor writers (Sprint 2 tutor tickets), the streak UI (D6KELE-11, done), streak badges, changing a user's past dates when they change time zone.

## Acceptance criteria (from the ticket)

1. Activity on 3 consecutive local days ending today → `{ days: 3, practicedToday: true }`; ending yesterday → `{ 3, false }`; last activity 2 days ago → `{ 0, false }`.
2. A user in `Asia/Seoul` or `America/New_York` doesn't lose the streak at UTC midnight (unit test with a fixed `at`).
3. Sending a chat message increments that day's `chatMessages`. Accepting a call increments both users' `callsCompleted`.
4. A writer failure never fails the message or call request.
5. `cd GG/Backend && npm run verify && npm run lint` pass with no new warnings. Tests ship in the same commit as the code. (No migrations in this task.)
