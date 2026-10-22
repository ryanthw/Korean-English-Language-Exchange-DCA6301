# Task 003 — Dashboard progress tracking (backend)

| | |
|---|---|
| Source | Jira **D6KELE-22** "Implement progress tracking logic – Backend" (Epic D6KELE-4, Sprint 1). Iteration Plan Feature 3 US1 AC2 (learning stats) and AC5 (trends). DDD Figure 6 (`UserDailyActivity`) |
| Specs | [features/home-dashboard.md](../features/home-dashboard.md) (Learning stats, Trends, Rules, Team decisions), [data-model.md](../data-model.md) (`UserDailyActivity`, schema-change rules), [api.md](../api.md) (`GET /api/dashboard/summary` → `learning`, `trends`), [architecture.md](../architecture.md) (layering, no in-memory state) |
| Owner / reviewers | Owner: Ryan Walker. Reviewers: Davis Ryan (D6KELE-19 dashboard API consumes this), Daniel Lim (D6KELE-21 streak shares `UserDailyActivity`), Brock Stoller |
| Branch | `task/003-progress-tracking` |
| Plan | [003-progress-tracking-plan.md](003-progress-tracking-plan.md) (agent-proposed; all decisions made by the owner 2026-10-22) |
| Depends on | Task 001a (PR #2) for migration numbering (`24create-Session.cjs`) and for trusted `userId` on the game routes. The services in this task take a `userId` argument and don't depend on the session code |

Task number 002 is reserved for the endpoint-hardening follow-up named in task 001.

## Why

The Home Dashboard's **Learning stats** and **Trends** widgets need server-side numbers that are cheap to read (≤ 2 s for the whole summary). The trend chart can't scan `GameSession` per request, so the design adds a per-user, per-local-day roll-up table, `UserDailyActivity`. This task builds that table, the code that fills it when XP is earned or a game is finished, and the read functions that produce the `learning` and `trends` blocks of the dashboard summary.

## Scope

**In scope**

1. **`UserDailyActivity` table**: migration `25create-UserDailyActivity.cjs` (with `down`), model, and `database/schema.mysql.sql`. Columns as in data-model.md. Backfill `xpEarned` and `gamesCompleted` from existing completed `GameSession` rows, grouped by user and local date (team decision 2026-10-11).
2. **`dailyActivityService.recordActivity(userId, deltas, { transaction })`**: an upsert-and-increment on (`userId`, local date), using `UserProfile.default_time_zone` (UTC if unset). It's shared, so other tasks (streak, chat, tutor, calls) call it too.
3. **Writers for progress data**: every place that awards XP records `xpEarned`, and every game submit records `gamesCompleted`. `POST /api/games/submit` (used by the Games page) also saves a completed `GameSession` row, which it doesn't today (plan D2).
4. **`progressService.getLearningProgress(userId)`**: returns the `learning` block: `wordsLearned`, `gamesPlayed`, `xp`, `level`, `xpIntoLevel`, `xpPerLevel`, `avgPronunciationScore`.
5. **`progressService.getTrends(userId, range)`**: returns the `trends` block. `range` is `7d` | `30d` | `all`; daily buckets for 7d/30d and weekly buckets for all-time; missing days/weeks filled with zeros.
6. **Tests** in `GG/Backend/test/`, written with each step (unit, DB and HTTP, per development.md → "Writing tests"). The plan lists them step by step.

**Out of scope (other tickets)**

- The `GET /api/dashboard/summary` route, controller and response assembly (D6KELE-19, Davis).
- Streak calculation and the chat-message and call writers (D6KELE-21, Daniel; plan D1).
- Changing the level curve or the pronunciation drill's scoring (plan D7, finding 5).
- Tutor-message writers and `TutorVocabulary` (AI Tutor tasks).
- Any frontend work, including the progress bar (D6KELE-13) and empty states (D6KELE-18).
- Fixing the in-memory `activeSessions` map in `gameLogicRoutes.js` (reported, not fixed).

## Acceptance criteria

1. `npm run migrate` on a freshly bootstrapped DB creates `UserDailyActivity` with composite PK (`userId`, `activityDate`), `ON DELETE CASCADE` to `useraccount`, utf8mb4. `db:migrate:undo` drops it.
2. After the migration, each user's backfilled `xpEarned` / `gamesCompleted` totals equal the sums of their completed `GameSession` rows. A session completed at 23:30 New York time lands on that New York date, not the next UTC date.
3. Finishing a solo game through the current Games page creates a completed `GameSession` row and increases that day's `gamesCompleted` by 1 and `xpEarned` by the XP awarded. Quest and challenge bonus XP also land in `xpEarned`.
4. Two writes for the same user and day from different processes don't lose an increment (single atomic upsert).
5. `getLearningProgress` returns values that match the DB for a seeded user, and a friendly zero-shape for a brand-new user (no nulls that would break the frontend). `xp`/`level`/`xpIntoLevel`/`xpPerLevel` match what the Games page shows.
6. `getTrends('7d')` returns exactly 7 daily points ending today (user's local date). `'30d'` returns 30. `'all'` returns weekly points from the user's first activity week to the current week. An invalid range falls back to `30d`. Each point's `activities` follows the plan's D6 definition.
7. Both read functions together use a fixed number of queries (no N+1) and only read the given user's rows.
8. `GG/Backend: npm run verify` and `npm run lint` pass with no new warnings.
