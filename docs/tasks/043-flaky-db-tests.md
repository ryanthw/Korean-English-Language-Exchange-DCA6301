# Task 043 — Fix the flaky DB tests (questRewards FK race and shared fixtures)

Jira: **D6KELE-56** · Follow-up from D6KELE-44 / PR #19 review · Plan: [043-flaky-db-tests-plan.md](043-flaky-db-tests-plan.md) · First numbered 035, which `035-preferred-partner-gender-dropdown` already used; renumbered in the PR #42 review

## Problem

The backend suite runs its test files in parallel against one MySQL database (CI and local). Some DB tests touch rows that another file creates or deletes at the same moment, so the suite sometimes fails and passes on a re-run.

- `questRewards.http.test.js` › "an individual quest pays its XP once…" (and the team quest test) sometimes gets a 500: `POST /api/quests/user/increment` writes `UserQuestProgress` for every active "any game" quest (`gameType` NULL), and `recommendationService.db.test.js` creates and deletes exactly such quests. When a delete lands mid-request, the insert fails its foreign key.
- The ticket comment (2026-10-29) also saw `identityGuards.http.test.js` › "removeTrueFriend records the session user" fail in a full run and pass alone.

## Scope

- Stop the tests from interfering with each other, starting with the two cases above.
- Keep the suite parallel unless the plan decides otherwise.
- Record the rule in `docs/development.md` → "DB and HTTP test rules", so new tests don't reintroduce it.

## Out of scope

- Route changes for production behaviour, unless the plan shows a real production path (see the plan, D2).
- Other flaky tests not seen so far.

## Acceptance criteria

1. The forced reproduction of the quest race (a held row lock, see the plan) no longer affects the questRewards route's results for this suite's fixtures.
2. `identityGuards` "removeTrueFriend records the session user" uses only rows it creates, runs (no skip) on a freshly bootstrapped DB, and cleans up.
3. **Done when (ticket):** the full suite passes 10 runs in a row against MySQL.
4. **[BE checks]** `cd GG/Backend && npm run verify && npm run lint` pass with no new warnings.
