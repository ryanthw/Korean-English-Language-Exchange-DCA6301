# Task 003 plan — Dashboard progress tracking (backend)

Status: **agent-proposed; all decisions (D1–D7) made by the ticket owner, Ryan Walker, 2026-10-22. Ready to implement.** No code has been written yet.

Task: [003-progress-tracking.md](003-progress-tracking.md) · Jira D6KELE-22

## What the code does today (findings)

1. **The Games page doesn't create `GameSession` rows.** `Games.tsx` submits every solo game through `submitGameResult` → `POST /api/games/submit` (`gameRoutes.js`). That handler updates `xp`, `level` and the `gameStats` JSON, but never inserts a `GameSession`. Only the `/api/games/<type>/start|submit` routes in `gameLogicRoutes.js` write `GameSession`, and the frontend doesn't call them. **Fixed in this task (D2).**
2. **`gameStats.games_played` is complete.** Both submit paths increment it (`gameRoutes.js` directly, `gameLogicRoutes.js` via `milestoneService.incrementGameStat`).
3. **XP per level isn't constant.** All four XP-awarding paths level up at `level × XP_PER_LEVEL` (500 from `config/game-runtime.json`: 500 XP to finish level 1, 1,000 for level 2, …), and `useraccount.xp` stores XP *into the current level*. api.md's `"xpPerLevel": 500` is only an example (D3, D7).
4. **XP is awarded in five places**, each with its own copy of the level-up loop: `gameRoutes.js` (`/submit`, `/award-xp`), `gameLogicRoutes.js` (`awardXp`: game submits + quest rewards), `challengeRoutes.js` (`awardXp`: winner bonus), and `questRoutes.js` (quest completion; found in step 4, and it hard-codes `500` instead of `XP_PER_LEVEL`). Each one gets the `recordActivity` hook.
5. **"Pronunciation drill" on the Games page is a multiple-choice quiz.** Its score is quiz accuracy, not a speech score. **Out of scope** (owner, 2026-10-22). `avgPronunciationScore` is kept as specced (D4).
6. `UserProfile.default_time_zone` stores IANA names (`UTC`, `America/New_York`, `Asia/Seoul`, …), so `Intl.DateTimeFormat` handles local dates. No date library is needed.
7. Task 001a (PR #2) adds `24create-Session.cjs`, so this task uses **25**.
8. `src/models/index.js` auto-loads every model file, so no registration edit is needed.
9. Unrelated, not fixed: `gameLogicRoutes.js` keeps active games in a module-level `Map` (`activeSessions`). That's correctness-critical in-memory state, against the Passenger rule.

## Decisions

Decided by the ticket owner, Ryan Walker, on 2026-10-22.

| # | Question | Decision |
|---|---|---|
| D1 | Who owns `UserDailyActivity` and its writers? | **This task** creates the table, model, `recordActivity` service and the game/XP writers. **D6KELE-21 (Daniel)** adds the chat-message and call writers and computes the streak. The AI Tutor tasks add the tutor writers |
| D2 | How do games on the current Games page get counted? | `POST /api/games/submit` also inserts a completed `GameSession` (`score` = % correct, `correct` = correct answers, `total` = questions, `xpEarned`), so other features get the data too. `gamesPlayed` reads `gameStats.games_played`, so history from before the change still counts |
| D3 | What does `xpPerLevel` mean? | Keep the api.md field names. `xpPerLevel` = XP needed to finish the **current** level under the real level rule, so `xpIntoLevel / xpPerLevel` is the progress-bar fraction. Fix the api.md example. **Tell Davis (D6KELE-19)** |
| D4 | Average pronunciation score | Keep as specced: the average `score` of completed `pronunciation-drill` sessions, as a percentage. `null` until the user has one |
| D5 | Ticket questions process | The ticket owner decides and records the decision here. Only changes that touch another owner's ticket get flagged to that person |
| D6 | What counts as an "activity" in the trend chart? | One per practice session: games, tutor sessions, connected calls/meetings, and one for chatting that day. See below |
| D7 | Level curve | Keep `level × 500` in this task, read through one `xpForLevel` helper. A different curve is a possible follow-up ticket. See below |
| D8 | Tests | Written alongside each step, per the convention in [development.md](../development.md) → "Writing tests" (set 2026-10-22). Each step below lists its tests |

### D6: what counts as an activity

The owner's intent: an activity is any **game played, conversation had, friend chatted with, or meeting**. Recommended definition, per user per local day:

```
activities = gamesCompleted        (1 per game finished)
           + tutorSessions         (1 per AI Tutor session with ≥ 1 learner message)
           + callsCompleted        (1 per voice/video call or meeting that actually connected)
           + (chatMessages > 0 ? 1 : 0)   (chatting with friends that day counts once)
```

Why each one is counted this way:

- **One unit = one practice session**, so the bars compare like with like. Counting each chat message or tutor message would let 30 quick messages outweigh 3 finished games and make the chart mostly chat volume.
- **Conversations:** a tutor *session* (not each message) and a finished *call* each count once. That needs two counter columns beyond DDD Figure 6, **`tutorSessions`** and **`callsCompleted`**. This task creates them (it already creates the table, so it's the cheapest moment). The AI Tutor tasks and D6KELE-21 write them. Until they do, they stay 0.
- **Friends chatted with:** counted once per day for now. Counting each *distinct friend* would need a per-friend record or an extra `MessageModel` lookup on every message sent. Worth revisiting if the team wants it.
- **Meetings: count the meeting held, not the scheduling.** Scheduling isn't practice, it can be inflated by scheduling and cancelling, and the streak definition (chat, call, game, tutor) doesn't include it. A meeting that takes place as a call counts through `callsCompleted`. Scheduled meetings already appear in the dashboard's "Up next" widget.
- The streak (D6KELE-21) and this chart use the **same activity sources**, so "I practiced today" means the same thing in both widgets.

Follow-ups: update data-model.md (`UserDailyActivity`: add `tutorSessions`, `callsCompleted`) and home-dashboard.md (Trends: activity definition) in step 1, and tell Daniel about the `callsCompleted` writer.

### D7: level curve

The real rule today is `level × 500` per level, which already grows linearly (500, 1,000, 1,500 …). The owner suggested something more varied.

- **Recommended:** keep the current curve in this task. Changing it re-levels every existing user and changes what the Games page shows. It isn't in D6KELE-22's scope, and any curve change has to be made in all five duplicated level-up loops at once (`questRoutes.js` also hard-codes `500`).
- In this task, add one helper, `xpForLevel(level)` in `gameConfig.js`, and have the dashboard read through it. A later "level curve" ticket can then merge the four loops into that helper and change the formula in one place (with a migration that recomputes stored levels, if needed).

## Changes

### New files

| File | Contents |
|---|---|
| `src/migrations/25create-UserDailyActivity.cjs` | `createTable('UserDailyActivity')`: `userId` INT FK → `useraccount.id` CASCADE, `activityDate` DATE, composite PK (`userId`, `activityDate`), `xpEarned`, `gamesCompleted`, `tutorMessages`, `tutorSessions`*, `chatMessages`, `speakingSeconds`, `callMinutes`, `callsCompleted` INT NOT NULL DEFAULT 0, `createdAt`, `updatedAt`, utf8mb4 (`tutorSessions`/`callsCompleted` per D6). **Backfill** in the same `up`: select completed `GameSession` rows (`userId`, `completedAt`, `xpEarned`) joined to `UserProfile.default_time_zone`, group by user + local date **in JS** (MySQL `CONVERT_TZ` needs time-zone tables that shared hosting may not have), `bulkInsert` in chunks. `down` = `dropTable`. Match the FK target name used by `14create-GameSession.cjs` |
| `src/models/UserDailyActivity.js` | ESM model, `freezeTableName`, composite PK, `belongsTo(UserAccount)` |
| `src/Service/localDate.js` | Pure helpers: `localDateFor(date, timeZone)` → `'YYYY-MM-DD'` (bad/empty zone → UTC), `addDays`, `weekStart` (Monday), `dateRange(start, end)`. Also used by the streak task |
| `src/Service/dailyActivityService.js` | `recordActivity(userId, deltas, { transaction, at = new Date() })`: looks up the user's zone, then one raw `INSERT … ON DUPLICATE KEY UPDATE col = col + VALUES(col)` for allowed columns only (atomic across processes). Unknown, negative or zero deltas are ignored. Errors are logged and never fail the caller (same non-fatal style as `saveGameSession`) |
| `src/Service/progressService.js` | `getLearningProgress(userId)` and `getTrends(userId, range)`. Pure shaping helpers are exported for tests |
| Tests | Listed per step below (D8) |

### Edited files

| File | Change |
|---|---|
| `src/route/gameRoutes.js` | `POST /submit`: after the XP update, insert a completed `GameSession` (D2) and `recordActivity(userId, { xpEarned: xpAwarded, gamesCompleted: 1 })`. `POST /award-xp`: `recordActivity(userId, { xpEarned: xpAmount })` |
| `src/route/gameLogicRoutes.js` | `awardXp` records `xpEarned` (game + quest XP). `saveGameSession` records `gamesCompleted: 1` |
| `src/route/challengeRoutes.js` | `awardXp` records `xpEarned` (winner bonus) |
| `src/route/questRoutes.js` | Quest-completion XP records `xpEarned` (added in step 4) |
| `src/Service/gameConfig.js` | Add `xpForLevel(level)` = `level × XP_PER_LEVEL` (D7). The existing loops aren't changed |
| `database/schema.mysql.sql` | `CREATE TABLE UserDailyActivity` |
| `docs/api.md` | `xpPerLevel` meaning (D3) |
| `docs/data-model.md`, `docs/features/home-dashboard.md` | D6 columns and activity definition |

## Read functions (fixed query count)

**`getLearningProgress(userId)`**: 3 queries, run in parallel:
1. `useraccount` → `xp`, `level`, `gameStats` (`gamesPlayed` = `games_played`, default 0).
2. One `GameSession` aggregate for `userId` + `status='completed'` (existing `userId,status` index): `SUM(CASE gameType='term-matching' THEN correct)` and `ROUND(AVG(CASE gameType='pronunciation-drill' THEN score))`.
3. `TutorVocabulary` count, skipped (0) while `db.TutorVocabulary` doesn't exist.

Result: `{ wordsLearned, gamesPlayed, xp, level, xpIntoLevel: xp, xpPerLevel: xpForLevel(level), avgPronunciationScore: number | null }`.

**`getTrends(userId, range)`**: 2 queries: the user's zone, then that user's `UserDailyActivity` rows in the window (`all`: every row). Missing buckets are filled with zeros in JS. Points: `{ date, xpEarned, activities }` (D6). `bucket`: `day` for 7d/30d, `week` (Monday start) for all.

Davis's summary endpoint (D6KELE-19) calls both and places them under `learning` and `trends`.

## Steps (each is one commit that keeps the app runnable and includes its tests)

**How it's kept testable.** Every computation is a pure, exported function that takes rows/values and `at` (the current time) as arguments: local dates, bucket filling, the activity formula, level math, delta filtering, backfill grouping. The DB-facing functions only fetch rows and call those helpers. So almost everything gets unit tests that run anywhere, and only the actual SQL needs DB tests (which run in CI and against your Docker DB).

| # | Step | Tests in the same commit |
|---|---|---|
| 1 | `localDate.js`. Doc updates for D3 and D6 (api.md, data-model.md, home-dashboard.md) | `localDate.test.js` (unit): 23:30 New York / 00:30 Seoul map to the right local date; unknown or empty zone → UTC; `weekStart` is Monday, including across a DST change; `dateRange` is inclusive and handles month/year boundaries |
| 2 | Migration 25 + model + schema SQL. Backfill grouping as a pure helper, `groupSessionsByLocalDay(rows, zonesByUser)`, used by the migration | `dailyActivityBackfill.test.js` (unit): grouping by user and local date, users with no profile → UTC, sessions without `completedAt` skipped. `userDailyActivity.db.test.js` (DB): table exists with composite PK, the cascade delete removes a user's rows. Manual: `migrate`, compare totals, `undo`, `migrate` |
| 3 | `POST /api/games/submit` saves a completed `GameSession` (D2). The row is built by a pure helper, `buildSoloGameSession({ userId, gameType, score, totalQuestions, xpAwarded, at })` | `soloGameSession.test.js` (unit): `score` as % (0, partial, perfect), `correct`/`total`, invalid totals rejected. `gamesSubmit.http.test.js` (HTTP + DB): a submit creates exactly one completed row for that user |
| 4 | `dailyActivityService.recordActivity` + writers in the three route files. Delta filtering as a pure helper, `cleanDeltas(deltas)` | `dailyActivityService.test.js` (unit): unknown, zero and negative deltas dropped; an empty result skips the query. `dailyActivityService.db.test.js` (DB): first write inserts, second write on the same day increments, two concurrent writes both count, writes land on the user's local date, a DB error doesn't throw |
| 5 | `xpForLevel` + `progressService` (`getLearningProgress`, `getTrends`). Shaping as pure helpers: `shapeLearning(account, aggregates, vocabCount)`, `countActivities(row)`, `buildTrendPoints(rows, range, today)` | `progressService.test.js` (unit): new-user zero-shape with `avgPronunciationScore: null`; `xpPerLevel` = `level × 500` at levels 1 and 3; `countActivities` follows D6 (chat counts once, calls via `callsCompleted`); 7d → 7 points and 30d → 30 points ending today; `all` → weekly from first activity; gaps zero-filled; bad range → 30d. `progressService.db.test.js` (DB): values match seeded rows; another user's rows never included |
| 6 | Final check | `npm run verify`, `npm run lint`, manual check (below), report |

## Verification

- `cd GG/Backend && npm run verify && npm run lint`.
- `docker compose up -d db` + import (docs/development.md) → `npm run migrate`. Compare `SELECT userId, SUM(xpEarned), SUM(gamesCompleted) FROM UserDailyActivity GROUP BY userId` with the same sums over completed `GameSession`. Then `npx sequelize-cli db:migrate:undo --name 25create-UserDailyActivity.cjs --config src/config/sequelize.config.cjs` and `migrate` again. (Plain `db:migrate:undo` reverts `add-xp-level-to-users.cjs` instead, because the unnumbered migrations sort last.)
- Manual: log in, play one solo game of each type on the Games page. Check for a new completed `GameSession` row per game (with `score` as a %), and that today's `UserDailyActivity` row went up by 3 games and the awarded XP. Call both service functions for that user from a scratch script.
- Not testable here: performance on the 1,000-user / 50,000-session seed (no seeder yet). The query shapes are index-friendly, but this isn't measured.

## Risks

- **Backfill size/time** on production: one pass over completed `GameSession` rows, chunked inserts. Small at current scale, and small anyway because the Games page never wrote `GameSession` before D2.
- **A user changes their time zone**: past rows keep their original dates; new writes use the new zone. Acceptable; flagged for the streak task.
- **Merge order with PR #2**: migration 25 assumes `24create-Session.cjs` lands first. If it doesn't, renumber before merging.
- **Writers aren't in a transaction with the game update** (v5's game routes don't use transactions). A crash between the XP update and `recordActivity` could miss one increment. Accepted, same as `saveGameSession`.
- **Existing `GameSession` readers see new rows (D2).** The readers today are `GET /api/challenges/user/:userId/stats` (`completedGameSessions` and session XP sums, which will now include solo Games-page games: intended, but a visible change on that page), `GET /api/games/sessions/:userId` (raw history; not called by the frontend), and the `deleteUser` cascade (unaffected). No reader uses `score` today.
- **`GameSession.score` scale**: rows from `/api/games/submit` store % correct (0–100), matching the `gameLogicRoutes` pronunciation drill. Check in step 3 that `gradeTermMatching`/`gradeGrammarQuiz` also return a 0–100 `score`. If not, record the mismatch in the report and don't change them.

## PR #4 review follow-up (2026-10-24)

The ticket owner, Ryan Walker, made decisions R1–R3 on 2026-10-24 in response to the PR #4 review at `613ec7e`. They amend D2 and D7.

| # | Review item | Decision / change |
|---|---|---|
| R1 | 1–2: `/submit` recorded activity for results it didn't save; XP used the raw `score` | `POST /api/games/submit` validates the result up front (`parseSoloGameResult`). An unknown `gameType`, a non-integer or non-positive `totalQuestions`, or a non-numeric `score` returns **400** and writes nothing. XP (`soloGameXp`) uses the correct count clamped to `0..totalQuestions`. Daily activity is recorded only when the `GameSession` row was saved. The Games page always sends valid input, so it's unaffected (amends D2) |
| R2 | 3, 9: two `recordActivity` calls per `gameLogicRoutes` game; the count could be skipped | One write per finished game: `saveGameSession` records `{ xpEarned, gamesCompleted: 1 }` right after `GameSession.create`. Game submits call `awardXp(…, { recordXp: false })`, and quest XP is still recorded by `awardXp`. The daily row then matches `GameSession`, the same way the backfill computes it |
| R3 | 6: level-up loops hard-code the rule | All five loops and the `xpToNext` responses use `xpForLevel` (amends D7). The curve is still `level × 500`, and merging the loops is still a level-curve follow-up |

Fixed without a decision:

- **4:** the migration backfill runs its inserts in one transaction, and drops the table if the backfill fails (MySQL commits `CREATE TABLE` implicitly), so `up` can be re-run. The select joins `useraccount`. In practice orphans can't occur, because `GameSession.userId` has an `ON DELETE CASCADE` FK. Memory: it loads 4 columns per completed session. Before this task only the unused `gameLogicRoutes` path wrote `GameSession`, so this is small.
- **5:** `recordActivity` rethrows when the caller passes a `transaction`, so the caller rolls back. It stays non-fatal without one.
- **8:** trend rows dated after the user's current local today (after a time-zone change) count toward today in every range.
- **9:** the upsert increments with placeholders (`col = col + ?`) instead of `VALUES(col)`. The `AS new` alias form would need MySQL ≥ 8.0.19 and doesn't work on MariaDB, and the production version isn't confirmed.

Found while testing (fixed at the owner's request, 2026-10-24):

- **Quest rewards never paid out.** This was a v5 bug. All four quest loops (individual and team, in `gameLogicRoutes.js` and `questRoutes.js`) checked `!progress.completed` after `progress.update()` had already set it, so quest XP and team `totalXP` were never awarded. They now use the value from before the update. Visible change: completing a quest now adds its XP (and the user's daily `xpEarned`), and team quests from the Games page add to the team's `totalXP`.

Kept as is, with reasons:

- **7 (`wordsLearned` sums `correct`):** this is the specced definition (home-dashboard.md → Learning stats: "approximate: v5 doesn't store individual game words"). Counting distinct words would need per-word storage, which belongs in a follow-up ticket if the team wants it.
- **9 (profile `SELECT` per call):** it's one indexed PK lookup. With R2, a game costs 2 queries in total.
- **10:** the `TutorVocabulary` guard is needed until the AI Tutor tasks add that model (now commented). The raw SQL uses the exact names the migrations create (`GameSession`, `UserDailyActivity`), which works on case-sensitive MySQL (`lower_case_table_names=0`, as in Docker). `SUM`/`AVG` strings go through `Number()` in `shapeLearning` (covered by unit tests).
