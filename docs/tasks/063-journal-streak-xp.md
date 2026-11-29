# Task 063: Journal entries count toward the streak and trends, and award daily XP (D6KELE-102)

**Jira:** [D6KELE-102](https://dca-6301.atlassian.net/browse/D6KELE-102) (Task, 2 pts) · **Epic:** [D6KELE-96](https://dca-6301.atlassian.net/browse/D6KELE-96) Writing Journal · **Sprint:** 3 · **Owner:** unassigned · **Depends on:** tasks 060 (counters), 062 (calls the hook)

## Goal

Writing and checking a journal entry is practice. The first successful check of the day keeps the streak alive, shows in the dashboard trends, and gives XP once (team decision 2026-11-19).

## Scope

- **Reward hook** in `journalService.js`, called from inside the check transaction (task 062):

  ```js
  export const DEFAULT_JOURNAL_DAILY_XP = 10;            // env JOURNAL_DAILY_XP (whole number ≥ 0)
  export async function awardFirstCheck(entry, userId, { transaction, env = process.env })
  // Once per local DAY, not per entry (task 059, J2: today's entry can be deleted and rewritten):
  // lock today's UserDailyActivity row (SELECT … FOR UPDATE; no row = 0)
  // if journalEntries for today is 0:
  //   lock useraccount → addXpToLevel(xp, level, amount) → save
  //   recordActivity(userId, { journalEntries: 1, xpEarned: amount }, { transaction })
  //   entry.xpAwarded = true
  //   return amount
  // else return 0 (re-checks, and a new entry after deleting today's, give nothing)
  ```

- **`streakService.js`:** add `journalEntries` to `PRACTICE_COUNTERS`, so `isPracticeDay` and the SQL count it.
- **`progressService.js`:** `countActivities` adds `journalEntries`, so the trends show it as an activity. The "Activities" label stays.
- **`.env.example`:** `JOURNAL_DAILY_XP=10` and `AI_DAILY_JOURNAL_CHECKS=3`, with comments.
- **`docs/features/home-dashboard.md`:** the streak and trend rules mention journal entries.
- **Tests:**
  - `isPracticeDay({ journalEntries: 1 })` is true;
  - `countActivities` includes the journal;
  - `awardFirstCheck` awards once, and a second call returns 0;
  - after deleting today's awarded entry, a new entry's first check returns 0 (DB test, `TZ=UTC`);
  - the env parsing falls back to the default for invalid values;
  - level-up works through `addXpToLevel`.

**Out of scope:** badges for journaling, and activity-feed events (the feed only shows other users' actions).

## Acceptance criteria

1. A user whose only activity today is one checked journal entry shows `practicedToday: true` and +1 activity in today's trend point (dashboard summary).
2. XP goes up by `JOURNAL_DAILY_XP` once per local day, however many re-checks there are, and the level-up rule applies.
3. Deleting an entry doesn't remove its streak or XP (task 059, J1), and a new entry after deleting today's earns no second XP (J2).
4. `cd GG/Backend && npm run verify && npm run lint` pass. Tests in the same commit. DB tests run with `TZ=UTC`.

## Refs

`src/Service/streakService.js` (`PRACTICE_COUNTERS`, `isPracticeDay`) · `src/Service/progressService.js` (`countActivities`) · `src/Service/gameConfig.js` (`addXpToLevel`) · `src/Service/tutorService.js` (tutor XP inside a transaction) · `docs/features/home-dashboard.md`
