# Plan: task 046, scheduleMeeting table name (D6KELE-61)

Spec: [046-schedule-meeting-table-name.md](046-schedule-meeting-table-name.md). **Status: approved by Davis with every recommendation (D1 b, D2 a, D3 b, D4 b); implemented and tested.**

## Findings (origin/main @ 5c915ed)

- `scheduleMeeting.js:163` (conflict SELECT, via the legacy mysql2 `pool`) and `:216` (INSERT, via `db.sequelize.query`) both say `meetingmodel`. Those are the only lowercase uses in `src/`.
- The tool's other raw queries are fine: `useraccount` really is lowercase (model `tableName: 'useraccount'`, the dump and `schema.mysql.sql`), and `FriendsModel` matches.
- `MeetingModel` has `created_at` / `updated_at` with `DEFAULT CURRENT_TIMESTAMP`, so the raw INSERT works once the name is right. There's no unique key, so the "Duplicate" branch never fires today (harmless; left alone).
- The INSERT's result is parsed defensively (`typeof results === 'number' ? results : results?.insertId`) to get the id for the activity event.
- `createMeeting` in APIController already switched to `db.Meeting.create` for the same casing problem. `upcomingService.fetchMeetings` uses `quoteIdentifier(db.Meeting.getTableName())` for raw SQL.
- CI runs `mysql:8.0` on Linux, so a DB test there would have caught this. The current test, `scheduleMeetingActivity.test.js`, mocks the pool and `db.sequelize.query` because of this bug.

## Decisions

| # | Question | Options | Recommendation |
|---|---|---|---|
| D1 | How to fix the two queries | (a) Keep both raw; build the table name with `quoteIdentifier(db.Meeting.getTableName())`. (b) Conflict SELECT as in (a); INSERT becomes `db.Meeting.create(...)`, and the event uses `row.id`. (c) Both through the model (`db.Meeting.findAll` with `Op` for the overlap) | **(b).** `create` gives the id directly instead of parsing a driver-specific result, and matches `createMeeting`. The SELECT stays raw with the same SQL, so the overlap logic doesn't change. (c) rewrites working logic for no gain |
| D2 | The mocked unit test | (a) Keep it, updated to mock `db.Meeting.create` instead of `db.sequelize.query`, and drop the "mocked because of this bug" note. (b) Delete it; the DB test covers it | **(a).** It covers two cases the DB test can't easily force: a failing event insert still schedules the meeting, and no event when the create fails |
| D3 | What the DB test covers | (a) Only the AC: one meeting row + one `meeting` event for the other user. (b) Also a second call for the same pair that must return "Time slot conflict" | **(b).** The bug was in the conflict SELECT first, so the test should run that query against a real row too |
| D4 | The other hard-coded `MeetingModel` in raw SQL (`APIController.js:118` account deletion, `meetingController.js:35`) | (a) Fix them here too. (b) Leave them; note them in the PR | **(b).** They use the right casing and work. They only ignore `MEETING_TABLE_NAME`, which nobody sets. Out of this bug's scope |

## Steps

1. **Reproduce first:** write the DB test, run it against `main`'s code on a Linux `mysql:8.0` container, and confirm it fails with "Table … doesn't exist" (or "Error checking for scheduling conflicts").
2. **Fix** `scheduleMeeting.js` as in D1: one `const table = …quoteIdentifier(db.Meeting.getTableName())` for the SELECT; `db.Meeting.create` for the INSERT; `recordEvent` gets `entityId: row.id`. Keep the error messages and the duplicate branch.
3. **Update** `scheduleMeetingActivity.test.js` (D2).
4. Run the DB test again (passes), then `npm run verify` with and without the DB, and `npm run lint`.

## Files

- Changed: `GG/Backend/src/mcp/tools/scheduleMeeting.js`, `GG/Backend/test/scheduleMeetingActivity.test.js`.
- New: `GG/Backend/test/scheduleMeeting.db.test.js`.
- No schema changes and no migration.

## Test plan (`scheduleMeeting.db.test.js`, runs only when `DB_HOST` is set)

- **Setup:** two `useraccount` rows with a random unique last name (the tool looks people up by name with `LIKE`), their `UserProfile` rows (timezone `UTC`), a `FriendsModel` row, and one `UserAvailability` slot each that overlaps (e.g. Monday 10:00–11:00 and 10:30–12:00).
- **Case 1:** `scheduleMeeting({ userId: A, targetUserName: '<B full name>' })` → `success: true`; exactly one `MeetingModel` row for the pair with the overlapping slot; exactly one `ActivityEvent` with `recipientId = B`, `actorId = A`, `eventType = 'meeting'`, `entityId = meeting id`.
- **Case 2 (D3):** call it again → `error: 'Time slot conflict'`, and still one meeting row.
- **Cleanup:** delete only the rows this file created (task 043 rule: test files don't touch each other's rows), close the `pool` and Sequelize.

## Risks

- The legacy `pool` must be closed in `after`, or the test runner hangs (as `matchingService.db.test.js` does).
- Name lookup uses `LIKE '%name%'` across all users. A random suffix in the last name keeps it from matching seed or other test users.
