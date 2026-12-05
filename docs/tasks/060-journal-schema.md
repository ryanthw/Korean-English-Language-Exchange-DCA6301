# Task 060: JournalEntry table and journal counters on UserDailyActivity (D6KELE-99)

**Jira:** [D6KELE-99](https://dca-6301.atlassian.net/browse/D6KELE-99) (Task, 2 pts) · **Epic:** [D6KELE-96](https://dca-6301.atlassian.net/browse/D6KELE-96) Writing Journal · **Sprint:** 3 · **Owner:** Ryan Walker · **Depends on:** task 059 (spec)

## Goal

Store journal entries, and count journal activity per user per local day.

## Scope

### Migration `35create-JournalEntry.cjs`

Use the next number in sequence; check open PRs first. Its `down` drops the table. Table `JournalEntry`:

| Column | Type | Notes |
|---|---|---|
| `id` | INT PK AUTO_INCREMENT | |
| `userId` | INT NOT NULL | FK `useraccount.id` ON DELETE CASCADE |
| `entryDate` | DATE NOT NULL | the user's local date (`localDate.js`) |
| `targetLanguage` | VARCHAR(20) NOT NULL | `English` / `Korean`, copied from the profile at first save |
| `content` | TEXT NOT NULL | ≤ 1000 chars (validated in the API) |
| `checkedContent` | TEXT NULL | `content` at the last successful check; `feedbackStale = content !== checkedContent` |
| `correctedText` | TEXT NULL | |
| `feedback` | JSON NULL | `JournalFeedbackItem[]` |
| `overallComment` | TEXT NULL | |
| `checkCount` | TINYINT UNSIGNED NOT NULL DEFAULT 0 | |
| `checkedAt` | DATETIME NULL | |
| `xpAwarded` | BOOLEAN NOT NULL DEFAULT false | this entry's check earned the day's XP (display). The once-per-day guard is `UserDailyActivity.journalEntries` (task 059, J2) |
| `tokenCount` | INT NULL | the last check, for quota measurement (as in `TutorMessage`) |
| `model` | VARCHAR(64) NULL | |
| `createdAt`, `updatedAt` | DATETIME NOT NULL | |

Indexes: **UNIQUE (`userId`, `entryDate`)** (one entry per day). It also serves the history list, so no second (`userId`, `entryDate` DESC) index ([plan](060-journal-schema-plan.md), D1).

### Migration `36add-journal-counters-to-UserDailyActivity.cjs`

Adds `journalChecks` INT UNSIGNED NOT NULL DEFAULT 0 and `journalEntries` INT UNSIGNED NOT NULL DEFAULT 0. Its `down` removes both.

### Models and schema file

- `src/models/JournalEntry.js` (ESM, `tableName: 'JournalEntry'`), with the association `UserAccount.hasMany(JournalEntry)`.
- Add the two attributes to `UserDailyActivity.js`, and both names to `DAILY_ACTIVITY_COUNTERS` in `dailyActivityService.js`, so `recordActivity` accepts them.
- `database/schema.mysql.sql`: the new table and columns.

**Out of scope:** endpoints (task 062) and the streak/XP rules (task 063).

## Acceptance criteria

1. `npm run migrate` works on a freshly bootstrapped database (Docker DB + the import in `docs/development.md`). Each migration's `down` works when undone **by name**: `db:migrate:undo --name 36add-journal-counters-to-UserDailyActivity.cjs …`, then `35…`. Never a bare `db:migrate:undo`, which reverts `add-xp-level-to-users.cjs`.
2. A second row for the same user and date fails on the unique key. Deleting the user cascades.
3. Unit tests for `cleanDeltas` include the new counters.
4. `cd GG/Backend && npm run verify && npm run lint` pass (no new lint warnings). Tests in `GG/Backend/test/` in the same commit as the code they test. DB tests run with `TZ=UTC`. No `sequelize.sync()` / `DB_SYNC_MODE=alter`.

## Refs

`docs/data-model.md` → Schema-change rules · `docs/development.md` → "Rolling back a migration" · examples: `src/migrations/30create-Tutor-tables.cjs`, `src/models/TutorSession.js`, `src/models/UserDailyActivity.js`
