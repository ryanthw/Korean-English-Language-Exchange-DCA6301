# Plan: Task 063, journal entries count toward the streak and trends and award daily XP (D6KELE-102)

**Status:** implemented (2026-12-02). The task file fully specifies the behavior, so there were no open decisions for the ticket owner. Branch `task/063-journal-streak-xp`, stacked on `task/062-journal-api` (#92), which includes #90 and #91. **Merge those first.**

## Files

| File | What |
|---|---|
| `src/Service/journalService.js` | `DEFAULT_JOURNAL_DAILY_XP = 10`, `readJournalDailyXp(env)` (whole number ≥ 0, else 10), and `awardFirstCheck(entry, userId, { transaction, env, at })` in place of task 062's placeholder hook (`applyJournalReward`, renamed to the task's name) |
| `src/Service/streakService.js` | `journalEntries` in `PRACTICE_COUNTERS` (so in `isPracticeDay` and the SQL) |
| `src/Service/progressService.js` | `countActivities` adds `journalEntries`, and the trends query selects it |
| `.env.example` | `# JOURNAL_DAILY_XP=10`, with a comment. It's commented out like the `AI_DAILY_*` lines next to it, because the default applies when it's unset. `AI_DAILY_JOURNAL_CHECKS` came in task 062 |
| `docs/features/home-dashboard.md` | The streak and activity rules include `journalEntries`. The "Planned (task 063)" note is gone |

## awardFirstCheck

Runs inside the task 062 check transaction. By the time it runs, the caller has locked the account and then today's activity row (review R1 order), so its own locks don't add a new lock order.

1. Read today's `journalEntries` `FOR UPDATE`. If it's above 0, return 0. Re-checks, and a new entry after deleting today's, end here (J2).
2. Otherwise:
   - add `JOURNAL_DAILY_XP` to `useraccount` with `addXpToLevel` (only when it's above 0);
   - `recordActivity({ journalEntries: 1, xpEarned: amount })`;
   - set `entry.xpAwarded = true` when XP was given;
   - return the amount.
3. With `JOURNAL_DAILY_XP=0`, the day's first check still counts as practice, with no XP. Small choice: `xpAwarded` stays false in that case.

## Tests

- `streakService.test.js`: `isPracticeDay({ journalEntries: 1 })` is true, and `journalChecks` alone is false.
- `progressService.test.js`: `countActivities` counts `journalEntries`, and doesn't count `journalChecks`.
- `journalService.test.js`: `readJournalDailyXp` defaults, accepts 0, and falls back to 10 for invalid values.
- `journal.http.test.js` (DB, `TZ=UTC`):
  - the first check gives 10 XP, sets `journalEntries` and `xpEarned`, and marks `xpAwarded`, while re-checks give 0;
  - two simultaneous first checks award XP once;
  - after deleting today's awarded entry, the new entry's check gives 0 and XP doesn't change (J2), and the activity stays (J1);
  - **AC1:** a user whose only activity today is one checked entry gets `practicedToday: true`, `days: 1`, and today's trend point has 1 activity and 10 XP (`GET /api/dashboard/summary`);
  - **AC2 level-up:** an account 3 XP below level 2 ends at level 2 with 7 XP;
  - `JOURNAL_DAILY_XP=0`: practice counted, no XP.

## Results (2026-12-02)

- `npm run verify`: 708 pass, 0 fail. `npm run lint`: clean.
- Full `TZ=UTC DB_HOST=127.0.0.1 DB_NAME=lm_fresh_060 npm test`: 983 pass, 0 fail, 0 skipped. `journal.http.test.js` passed 3 runs in a row (concurrency test included).
