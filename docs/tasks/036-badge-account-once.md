# Task 036 — Load the user account once in getAllBadgesWithProgress

| | |
|---|---|
| Source | Jira **D6KELE-57** "Load the user account once in getAllBadgesWithProgress - Backend". Follow-up from the D6KELE-44 / PR #19 review (optional performance nit) |
| Specs | [features/home-dashboard.md](../features/home-dashboard.md) → Milestones (output unchanged), [development.md](../development.md) → "Writing tests" |
| Owner / reviewers | Owner: Daniel Lim. Reviewers: TBD |
| Branch | `task/036-badge-account-once` |
| Plan | [036-badge-account-once-plan.md](036-badge-account-once-plan.md) |
| Depends on | Nothing |

## Why

PR #19 cached stats by `criteriaType` inside `getAllBadgesWithProgress`, bringing it from 25 to 10 queries. `getUserStat` still runs `UserAccount.findByPk` once for each of the 6 criteria types read from the account (`games_played`, `term_matching_played`, `grammar_quiz_played`, `pronunciation_played`, `perfect_score`, `level_reached`). Loading the account once per call brings it to about 5 queries. Not urgent: the dashboard summary is at p95 22 ms against a 2 s budget.

## Scope

**In scope**

1. `GG/Backend/src/Service/milestoneService.js`: `getAllBadgesWithProgress` loads the `UserAccount` at most once per call and passes it to the game/level stat lookups.
2. `getUserStat`'s behaviour for its other caller, `checkAndAwardBadges`, stays the same.
3. Same output: the AC4 tests in `test/milestoneService.db.test.js` pass **unchanged**. Tighten that file's query-count assertion.

**Out of scope**

- `checkAndAwardBadges`'s own query count (it still loads the account per unearned badge). Note it as a possible follow-up, don't change it here.
- Any change to the badge list, the dashboard's `milestones` shape or the badge routes.

## Acceptance criteria

1. `getAllBadgesWithProgress` sends at most **5** SQL statements with today's active badges (2 badge reads + 1 account + friends count + quests count), asserted in `milestoneService.db.test.js`.
2. The existing AC4 and AC3 tests in `milestoneService.db.test.js` pass without changes to their expectations.
3. `checkAndAwardBadges` behaves as before.
4. **[BE checks]** `cd GG/Backend && npm run verify && npm run lint` pass with no new warnings. Tests ship in the same commit as the code.
