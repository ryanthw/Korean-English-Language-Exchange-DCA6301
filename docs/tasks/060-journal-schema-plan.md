# Plan: Task 060, JournalEntry table and journal counters on UserDailyActivity (D6KELE-99)

**Status:** decision made by the ticket owner (Ryan Walker), 2026-12-02. Branch `task/060-journal-schema`. Spec: [060-journal-schema.md](060-journal-schema.md), `docs/data-model.md` → `JournalEntry`, [features/writing-journal.md](../features/writing-journal.md).

**Ticket:** [D6KELE-99](https://dca-6301.atlassian.net/browse/D6KELE-99), epic D6KELE-96. Unblocks task 062 (Journal API, D6KELE-101), which PRs #79 (task 066) and #77 (task 067) wait on.

## Decisions (Ryan Walker, 2026-12-02)

| # | Question | Decision |
|---|---|---|
| D1 | The spec lists UNIQUE (`userId`, `entryDate`) **and** (`userId`, `entryDate` DESC). Keep both? | **Unique index only.** MySQL 8 serves `WHERE userId = ? ORDER BY entryDate DESC` from it with a backward scan, so a second index only adds write cost. A DB test checks the `EXPLAIN` (the unique key, no filesort). `data-model.md` and the task doc updated |

Followed the spec as written (no decision needed): `journalChecks`/`journalEntries` are `INT UNSIGNED` as specced, although the older counters are signed `INT`; `checkCount` is `TINYINT UNSIGNED`; the tables are `utf8mb4` for Korean text.

## Changes

- `src/migrations/35create-JournalEntry.cjs` (table + unique key, FK `useraccount` CASCADE; `down` drops the table).
- `src/migrations/36add-journal-counters-to-UserDailyActivity.cjs` (`down` removes both columns, newest first).
- `src/models/JournalEntry.js` (`belongsTo(UserAccount)`); `UserAccount.associate` gets `hasMany(JournalEntry, { as: 'journalEntries' })`.
- `UserDailyActivity.js`: the two attributes. `dailyActivityService.DAILY_ACTIVITY_COUNTERS`: both names, so `recordActivity` accepts them.
- `database/schema.mysql.sql`: the table and the two columns.

## Tests

- `test/dailyActivityService.test.js`: `cleanDeltas` keeps the journal counters and drops zero/negative ones (AC3).
- `test/journalEntry.db.test.js`: Korean text + JSON feedback + defaults; a second row for the same user and day fails on the unique key, other days/users don't (AC2); deleting the user cascades (AC2); the history `EXPLAIN` uses the unique key with no filesort (D1); `recordActivity` increments both counters.

## Results (2026-12-02)

- Fresh scratch DB in the Docker MySQL (`lm_fresh_060`): `database-import-all-in-one.sql`, then `npm run migrate` → 35 and 36 migrate (AC1). Undo **by name**, 36 then 35 → both revert; `JournalEntry` and the two columns are gone, `useraccount.xp` untouched. `npm run migrate` again → both migrate.
- `TZ=UTC` DB tests on that DB: `journalEntry.db`, `dailyActivityService(.db)`, `userDailyActivity.db` all pass.
- `npm run verify`: 665 pass, 0 fail. `npm run lint`: clean.
- Full `TZ=UTC` `npm test` on `lm_fresh_060`: 923 of 924 pass. The one failure is in `tutor.http.test.js` (active-scenario count). It's the known tutorScenarios cross-file race: this branch doesn't touch tutor code, and the file passes on its own (82/82 with the journal and daily-activity tests).
