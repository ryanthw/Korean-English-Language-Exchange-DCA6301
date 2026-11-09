# Task 036 plan — Load the user account once in getAllBadgesWithProgress

Status: **approved 2026-11-09 (Daniel Lim), D1–D4 as recommended.**

Jira D6KELE-57. Branch `task/036-badge-account-once` from `origin/main` (235738e). Number 036 was free on origin (tasks and branches) on 2026-11-09.

## Findings

1. `getUserStat(userId, criteriaType)` (private, `milestoneService.js:50`) runs `db.UserAccount.findByPk(userId)` for 5 game-stat types (read from `gameStats`, a JSON string or object) and for `level_reached` (`user.level || 1`). A missing user gives 0 for all six. `friends_count` and `quests_completed` are counts on other tables. Any error is logged and gives 0.
2. Callers (searched `src/` and `test/`): only `checkAndAwardBadges` and `getAllBadgesWithProgress`. `getAllBadgesWithProgress` is used by `GET /api/badges/:userId/all` (`badgeRoutes.js`) and `getDashboardMilestones` (dashboard summary).
3. Today's active badges use 8 distinct criteria types, 6 of them from the account. So a call is 2 (badges + earned badges) + 8 = **10** queries; with one account load it's 2 + 1 + 2 = **5**.
4. `milestoneService.db.test.js` → "runs one stat query per distinct criteriaType" asserts `n <= 2 + distinctTypes` (10). The AC4 test checks the full output against seeded stats; it doesn't change.
5. `milestoneService.test.js` (unit, no DB) already imports the module, so a new exported pure helper can be unit-tested there.

## Decisions

| # | Decision | Options | Recommendation |
|---|---|---|---|
| D1 | How the account is shared | (a) **Pure helper `statFromAccount(account, criteriaType)` + an optional `loadAccount` argument on `getUserStat`**, defaulting to `() => db.UserAccount.findByPk(userId)`. `getAllBadgesWithProgress` passes a loader that runs the query once and reuses the promise. (b) Load the account up front in `getAllBadgesWithProgress` and pass the row. (c) A new `getUserStats(userId, types)` that batches everything | **(a).** `checkAndAwardBadges` keeps calling `getUserStat(userId, type)` exactly as now. The lazy loader skips the query if no active badge reads the account, which (b) can't. The JSON/level parsing moves into a pure function that gets unit tests (development.md: "put the logic in pure functions"). (c) is a bigger rewrite than the ticket asks for |
| D2 | Error behaviour | If the single account load fails, each of the 6 account types logs a warning and gives 0, as when each of their 6 loads failed before. No change to the output on failure | Keep, as described |
| D3 | Query-count assertion | (a) **Exact:** `2 + (any account type ? 1 : 0) + number of other distinct types`, computed from the active badges (5 today). (b) Hard-coded `<= 5` | **(a)**, with `assert.equal`: still holds if badges are added, and catches a regression back to per-type loads |
| D4 | `checkAndAwardBadges` | Leave it (ticket: keep its behaviour). It loads the account once per unearned account-type badge, up to 18 per game end | Leave it. Mention as a possible follow-up in the PR |

## Changes

`GG/Backend/src/Service/milestoneService.js`:

```js
const ACCOUNT_CRITERIA = new Set(['games_played', 'term_matching_played', 'grammar_quiz_played', 'pronunciation_played', 'perfect_score', 'level_reached']);

/** A badge stat read from a UserAccount row (null = no such user → 0). */
export function statFromAccount(account, criteriaType) {
  if (!account) return 0;
  if (criteriaType === 'level_reached') return account.level || 1;
  const stats = account.gameStats ? (typeof account.gameStats === 'string' ? JSON.parse(account.gameStats) : account.gameStats) : {};
  return stats[criteriaType] || 0;
}

async function getUserStat(userId, criteriaType, loadAccount = () => db.UserAccount.findByPk(userId)) {
  try {
    if (ACCOUNT_CRITERIA.has(criteriaType)) return statFromAccount(await loadAccount(), criteriaType);
    // friends_count / quests_completed / default: unchanged
  } catch … // unchanged
}
```

`getAllBadgesWithProgress`: `let account; const loadAccount = () => (account ??= db.UserAccount.findByPk(userId));` and `getUserStat(userId, badge.criteriaType, loadAccount)`. Nothing else in the function changes.

## Tests (same commit)

- **Unit** `test/milestoneService.test.js` → `describe('statFromAccount')`:
  - `gameStats` as a JSON string and as an object → the value; a missing key → 0;
  - `gameStats` null → 0 for game types;
  - `level_reached`: `level: 6` → 6, `level: null` → 1;
  - no account (null) → 0 for both kinds;
  - an unknown/non-account type on a real account → 0 (current `stats[type] || 0` behaviour).
- **DB** `test/milestoneService.db.test.js`: the query-count test becomes the exact count from D3 (5 today) and its name says "loads the account once". AC4 and AC3 tests unchanged.

## Verification

- `cd GG/Backend && DB_HOST= npm run verify` (syntax + unit tests; the DB tests skip) and `npm run lint`.
- This PC has no MySQL, so **the DB tests (AC4, AC3, query count) run only in CI**, which sets `DB_HOST`. The PR waits for green CI before review.

## Risks

- Low. The output is pinned by the unchanged AC4 test. The only behavioural difference: within one call, a transient error on the single account load now zeroes all six account stats together, where before a later load could have succeeded. The same call already returns 0 on any error, so this is acceptable.
