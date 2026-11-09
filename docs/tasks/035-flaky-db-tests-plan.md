# Task 035 plan — Fix the flaky DB tests

Status: **approved by the ticket owner (Davis Ryan), 2026-11-09: all recommendations (D1–D4) as written.** Implemented on `task/035-flaky-db-tests`.

Task: [035-flaky-db-tests.md](035-flaky-db-tests.md) · Jira D6KELE-56 · Branch `task/035-flaky-db-tests` from `origin/main` at `10922f9` (after #35 and #36).

## What I found

All checks ran on Node 22 and MySQL 8 in throwaway containers, on a fresh import of `database-import-all-in-one.sql` plus `npm run migrate`, with `npm test` exactly as CI runs it.

1. **The flake doesn't show up on demand any more.** Current `main` passed **10 of 10** full runs (46–54 s each). The two quest files run together 25 times also passed 25 of 25. The window is narrow and depends on machine timing, which is why CI saw it and this machine doesn't. So "10 runs in a row" alone can't prove a fix; it already passes.
2. **The quest race is real, and the ticket's cause is right.** I forced the timing: another connection deletes an active quest and holds the row lock while `POST /api/quests/user/increment` runs, then commits.

   | Quest | Result |
   |---|---|
   | `gameType` NULL, like `recommendationService.db.test.js` creates | **500**, log: foreign key constraint fails |
   | Its own `gameType` (fix a) | 200, the route never reads it |
   | The next request | 200 |

   The cause is `recommendationService.db.test.js:147`: its five quests have no `gameType`, and the route treats NULL as "any game", so every `user/increment` call from any file picks them up. `questRewards` and `activityEvents` already use their own random `gameType` for this reason.
3. **The route's production risk is small.** The only API that removes a quest is `DELETE /api/quests/:id`, which is `devOnly` and only sets `isActive = false`, so no row disappears in production. The FK error needs someone deleting `Quest` rows directly in the database.
4. **`identityGuards` "removeTrueFriend records the session user" borrows other files' users.** It doesn't create rows: it picks the first two existing profiles with no friendship between them (`identityGuards.http.test.js:332`). On a fresh sample DB there are none, so it **skips** (the "1 skipped" in CI). But while other files run, their temporary profiles exist, so in 9 of my 10 runs it found a pair (skipped dropped from 2 to 1) and ran against users another file was about to delete. That matches the ticket comment's failure. I didn't catch it failing, so this is inferred from the code and the skip count.
5. **Nothing leaks.** One full run left no extra accounts, profiles, quests, friendships, requests or meetings behind.

## Decisions (waiting for Davis)

| # | Question | Options | Recommendation |
|---|---|---|---|
| D1 | Fix the quest race | (a) Give the recommendation test's quests their own random `gameType`, as `questRewards` does. (b) Run DB files one at a time. | **(a).** Test-only, one line, and proven by the forced reproduction above. `loadFacts` doesn't filter on `gameType`, so the test still checks the same thing |
| D2 | Also make `user/increment` skip a quest that disappears mid-request (the ticket's option b) | (a) Not now. (b) Catch the FK error per quest and skip it | **(a).** Production only soft-deletes quests (finding 3), so it only protects against manual DB edits. If you want it anyway, it's about 5 lines plus a test |
| D3 | Fix `identityGuards` | (a) Create its own two users and profiles in `before` and delete them in `after`. (b) Leave it | **(a).** It then never touches other files' rows, and it **runs on every CI build instead of skipping**, which also removes the "1 skipped" |
| D4 | Run the DB tests serially (`--test-concurrency=1`, the ticket's option c) | (a) No, keep parallel. (b) Yes for DB files | **(a).** Serial would roughly multiply the ~50 s suite time and hide the next shared-row bug instead of fixing it. The parallel suite also catches real concurrency problems |

## Changes (with the recommendations)

| File | Change |
|---|---|
| `GG/Backend/test/recommendationService.db.test.js` | Quests get `gameType: \`rec-${random}\`` (D1) |
| `GG/Backend/test/identityGuards.http.test.js` | "removeTrueFriend" creates and deletes its own two users and profiles; no more skip (D3) |
| `docs/development.md` → DB and HTTP test rules | One rule: don't pick existing rows by query, and don't create rows another route matches globally (e.g. an active quest with `gameType` NULL) |

No app code, migration or API change.

## Tests and checks

- The forced race script against the changed fixtures: the recommendation test's quests are never read by `user/increment` (checked by running the race with its exact fixture).
- `identityGuards` alone on a fresh DB: the test runs (not skipped) and passes, 3 times.
- **Done when:** the full suite, 10 runs in a row on a fresh MySQL 8 DB, all pass, and the skipped count is 1 (the unrelated `upcomingService` case) in every run.
- Mutation check: put back `gameType` NULL in the fixture and confirm the forced race fails again; make `identityGuards` pick an existing pair again and confirm the skip comes back.
- `npm run verify` with and without a DB, and `npm run lint`.

## Results

Node 22 and MySQL 8 in throwaway containers, fresh import plus `npm run migrate`.

- **Forced race against the real fixture** (the script reads the test file and builds the quest the same way): `user/increment` returns **200** while the fixture quest is deleted under a held lock. Before: 500.
- **`identityGuards` alone, 3 runs:** 116 pass, 0 skipped each time (the removeTrueFriend case used to skip on a fresh DB). No accounts left behind.
- **Mutation checks:** removing the fixture's `gameType` brings the 500 back; making `identityGuards` lose its own users fails the file.
- **`npm run verify` with the DB:** 214/214 files parse; 560 tests, 559 pass, 0 fail, 1 skip (`upcomingService`: no `VideoCallInvite` table, unrelated).
- **`npm run verify` without the DB:** 410 of 410 pass. **`npm run lint`:** no errors or warnings.
- **Done when: 10 full runs (`npm test`, as CI) in a row: 10 of 10 passed**, 560 tests each, 0 skipped. The `upcomingService` skip only happens on the first run against a fresh DB: some test file creates `VideoCallInvite` through `sequelize.sync`, and later runs find it (existing behaviour, not changed here).
- **Leaks:** 3 more full runs on a fresh DB left no extra accounts. (A +2 seen during verification came from the mutation check above, which skips its own cleanup on purpose.)

**Not shown:** the original flake failing naturally (it didn't in 10 runs before the change either, finding 1). CI is the real check.

## Risks

- **The flake can't be shown failing naturally here**, so the evidence is the forced reproduction plus clean runs. CI is the real test; if it goes red again, the failing test name will tell us whether it's a third case.
- Other DB tests may share rows in ways I haven't found. The new docs rule is meant to stop new ones.
