# Plan: Task 078, tutor recap has no words when Node isn't on UTC (D6KELE-78)

**Status:** approved by the ticket owner (Ryan Walker) 2026-11-28. AC3 measured: production Node is EST (below). **T1 = (b) variant:** shift the existing production rows with a one-off `UPDATE` run during the next deploy (see "Deploy step"), not a migration. T2 is moot (the zone was read from the data).

**Ticket:** [D6KELE-78](https://dca-6301.atlassian.net/browse/D6KELE-78) (Bug, Sprint 3). Caused by PR #38 (D6KELE-32), found in the PR #48 review. **Refs:** task 039 plan (D6KELE-70: production MySQL is `SYSTEM` = EST; D2a "leave old rows"), `recommendationService.findOnlineFriends` and `socialStatsService` (already use `bind` and say why), `src/config/connectDB.js:69` (`timezone: 'Z'`).

## Problem (verified in the code)

Sequelize formats `Date` values in `replacements` in **Node's local time zone**, but `bind` values and model writes in the connection zone (`Z`, UTC). Three raw writes pass a `Date` through `replacements`:

| Where | Column(s) | Effect when Node isn't on UTC |
|---|---|---|
| `tutorService.buildVocabularyUpsert` (`tutorService.js:233`, run at `:390`) | `TutorVocabulary.lastSeenAt`, `createdAt`, `updatedAt` | **Bug:** `/end` selects words with `lastSeenAt >= session.startedAt` (a UTC model write), so on EST every word looks 5 h old and the recap's `newVocabulary` is empty. The vocabulary page's "last seen" and its sort are 5 h off |
| `dailyActivityService.buildUpsert` (`dailyActivityService.js:34`, run at `:60`) | `UserDailyActivity.createdAt`, `updatedAt` | Cosmetic (`activityDate` is a computed `YYYY-MM-DD` string, not a `Date`) |
| `meetingCallService.recordMeetingConnected` (`meetingCallService.js:22`) | `MeetingCallActivity.createdAt` | Cosmetic (`activityDate` is a string) |

Every other `replacements` use in `src/` (`challengeRoutes`, `models/index`, `APIController:831`, `recommendationService:241`, `userService`, `upcomingService`, `progressService`, `postcardService`) passes only ids or strings: checked 2026-11-28. `src/data/tutorScenarios.cjs:357` (migration 31's seed data) also passes `now`, but it only sets the scenarios' `createdAt`, already ran in production, and a migration's data shouldn't change after it ran: left alone.

**AC3 result (2026-11-28, ticket owner, phpMyAdmin):** comparing `TutorVocabulary.createdAt` with its session's `startedAt` on the 10 newest rows (ids 7–18, all 2026-11-16) gives `diff_min` −296 to −299. **Production Node runs on EST** (UTC−5): the bug is live, and every production recap since the deploy had an empty `newVocabulary`. Saved recaps can't be repaired; the summary is written at `/end`.

**Production:** D6KELE-68 (the Sprint 2 deploy) is **Done**, so the tutor has been live since 2026-11-15. If the Plesk Node process runs on EST (likely: MySQL on the same host is EST), production recaps have had no words since then. AC3 settles it.

## Decision for the ticket owner

| # | Question | Options | Recommendation |
|---|---|---|---|
| T1 | `TutorVocabulary` rows written before the fix (if Plesk Node is EST, their `lastSeenAt`/`createdAt`/`updatedAt` are 5 h early) | (a) Leave them, like task 039 D2a. After the fix, a word seen before the deploy shows a "last seen" 5 h early and may sort slightly out of order against new words. (b) A one-off migration that adds the production offset to rows written before the deploy | **(a).** Only the display time of old words is off; the recap only looks at the current session's words, which are written after the fix. A DST-correct shift needs MySQL time-zone tables or a hard-coded offset and the deploy timestamp, which is risky for little gain. If AC3 shows Plesk Node is UTC, nothing was ever shifted and the question is moot |

## Deploy step (production only, once)

At the next deploy, **with the app disabled, after Deploy now and before Enable Node.js** (so no old-code write lands after it), run in phpMyAdmin:

```sql
-- D6KELE-78: rows written by the EST Node process before the fix are 5 h early.
-- Every row is after 2026-11-01 (end of daylight time), so +5 h is exact.
-- updatedAt is shifted only where the raw upsert wrote it last (updatedAt = lastSeenAt). Marking a word
-- mastered is a model update (tutorService saveTurnVocabulary), which already wrote updatedAt in UTC.
-- MySQL applies SET assignments left to right, so updatedAt must come before lastSeenAt.
SELECT COUNT(*), SUM(updatedAt = lastSeenAt), MIN(createdAt), MAX(updatedAt) FROM TutorVocabulary;   -- note the numbers
UPDATE TutorVocabulary
   SET updatedAt  = IF(updatedAt = lastSeenAt, updatedAt + INTERVAL 5 HOUR, updatedAt),
       lastSeenAt = lastSeenAt + INTERVAL 5 HOUR,
       createdAt  = createdAt  + INTERVAL 5 HOUR;
```

Run it **once**: a second run shifts again. Not a migration, because dev databases weren't written by an EST process in the same way. `UserDailyActivity` and `MeetingCallActivity` timestamps are cosmetic and left as they are. Saved recaps aren't touched.

## Changes

1. **`tutorService.buildVocabularyUpsert`** → returns `{ sql, bind }` with named bind parameters (`$userId, $sessionId, $term, $translation, $language, $at`; `$at` reused for `lastSeenAt`, `createdAt`, `updatedAt` and the `ON DUPLICATE KEY UPDATE`). The caller at `:390` passes `bind` instead of `replacements`. Add a one-line comment pointing to the reason, like `recommendationService.js:164`.
2. **`dailyActivityService.buildUpsert`** → `{ sql, bind }`. Column names stay validated against `DAILY_ACTIVITY_COUNTERS` (no change to `cleanDeltas`); amounts become `$a0…$aN`, plus `$userId`, `$activityDate`, `$now`. Caller at `:60` updated.
3. **`meetingCallService.recordMeetingConnected`** → `bind: { userId, meetingId, activityDate, now: new Date() }`.
4. **`docs/development.md` → "Writing tests"** (or the existing time-zone note there): one line: "Raw queries that write a `Date` use `bind`, not `replacements` (D6KELE-78)."
5. No migration, no model change, no API change, no frontend change.

## Tests (same commit as the code)

- **`test/tutorService.test.js` / `test/dailyActivityService.test.js`:** update the `buildVocabularyUpsert` / `buildUpsert` unit tests to the `bind` shape: every `$name` in the SQL has a bind value, no `?` placeholders remain, no `replacements` key, the `Date` is passed as a `Date`.
- **New `test/rawDateWrites.db.test.js`** with `process.env.TZ = 'America/New_York'` set before anything imports the DB (as `connectDB.db.test.js:10` does; `node --test` runs each file in its own process). With a fixed instant `2026-11-13T12:00:00Z`:
  - the vocabulary upsert (insert, then the duplicate path) stores `lastSeenAt` as `2026-11-13 12:00:00` (`SELECT CAST(lastSeenAt AS CHAR)`), and reading it through the model gives back the same instant;
  - `recordActivity` stores `createdAt`/`updatedAt` in UTC;
  - `recordMeetingConnected` stores `createdAt` in UTC.
  Each assertion fails on the old code (verified by running the file against `main` first).
- **Existing `test/tutor.http.test.js`:** run under both zones (AC2): `TZ=UTC` and `TZ=America/New_York`. Its 6 `/end` recap tests fail on `main` under New York today (per the ticket) and should pass after the fix. The new DB test file is the permanent CI guard, so CI doesn't need a second time-zone run.

## Verification

- `cd GG/Backend && npm run verify && npm run lint`.
- With the local DB: `TZ=UTC node --env-file=.env --test test/tutor.http.test.js test/rawDateWrites.db.test.js test/dailyActivityService.db.test.js test/meetingConnected.http.test.js`, then the same with `TZ=America/New_York`. I'll report both results.
- **AC3, needs the Plesk admin:** the ticket's command is `node -e "console.log(Intl.DateTimeFormat().resolvedOptions().timeZone)"`, but "Run Node.js commands" only takes `run <npm script>` (D6KELE-54 notes) and the SSH terminal has no `node`. Try the command in the panel first. If it's refused, the fallback is the decision T2 below. I'll record the result on the ticket.

| # | Question | Options | Recommendation |
|---|---|---|---|
| T2 | How to read the Plesk Node zone if the panel won't run `node -e` | (a) Add a tiny `"tz:check"` npm script to `package.json` in this PR (prints the zone and `new Date().toString()`), run `run tz:check` after the next deploy. (b) Don't add anything; infer from production data (compare a fresh `TutorVocabulary.lastSeenAt` with its session's `startedAt` in phpMyAdmin) | **(b) first**, since it needs no code and answers the only question that matters (are the writes shifted). (a) only if (b) is ambiguous |

## Risks

- `bind` turns the query into a prepared statement in mysql2. `findOnlineFriends` and `socialStatsService` already do this in production, so the driver path is proven. `ON DUPLICATE KEY UPDATE` with a reused named parameter is supported (Sequelize expands each `$name` occurrence).
- Merge order: tasks 060/063 (journal) add counters to `DAILY_ACTIVITY_COUNTERS`; that list isn't changed here, so a rebase is trivial.

## Results (2026-11-28)

- Implemented as planned: `buildVocabularyUpsert`, `dailyActivityService.buildUpsert` and `recordMeetingConnected` use named `bind` parameters. `docs/development.md` → "Write code so it can be tested" has the rule. Beyond the plan: nothing.
- **Before the fix**, `TZ=America/New_York node --env-file=.env --test test/tutor.http.test.js`: 57/63, the 6 `/end` recap tests fail (as the ticket says).
- **New `test/rawDateWrites.db.test.js`** (forces `America/New_York`): 5/5 on the fix; on the old code 4 fail (vocabulary insert/repeat, the recap rule, `UserDailyActivity` and `MeetingCallActivity` timestamps).
- **AC2**, with the local DB: `tutor.http`, `rawDateWrites.db`, `dailyActivityService.db`, `meetingConnected.http`, `tutorDailyLock.db`, `streakService.db`, `socialStatsService.db`, `userDailyActivity.db`: **102/102 under `TZ=America/New_York` and 102/102 under `TZ=UTC`**.
- `npm run verify`: 633/633 (DB tests skipped without `DB_HOST`). `npm run lint`: clean.
- Full suite with the DB: 865/869 in both zones. The 4 failures are **pre-existing on `main`** (same 4 there, twice) and come from a race between test files, not from this change: `tutorScenarios.test.js` runs migration 31's `down` while `tutor.http.test.js` has sessions on `cafe-order-ko`, so `down` deactivates it and leaves it inactive. Running just those two files together reproduces it. CI on `main` is green (timing). Follow-up Bug proposed.
- **Deploy:** the one-off `UPDATE` in "Deploy step" must run at the next deploy, with the app disabled.
