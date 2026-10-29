# Task 015 plan — Social stats and milestones data (backend)

Status: **agent-proposed; D1–D6 decided by the ticket owner, Davis Ryan, 2026-10-28 (all as recommended).** Numbered 015 because task 014 is D6KELE-29 (tutor research).

Task: [015-social-milestones.md](015-social-milestones.md) · Jira D6KELE-44

## What the code does today (findings)

1. **`getSummary` isn't on `main` yet.** It's in PR #13 (D6KELE-19, open), where `SECTION_LOADERS.social` and `.milestones` are `null` stubs, each one line to replace. Everything else this task needs is on `main`.
2. **A new user's "next" badges are never all at 0.** Accounts start at `level 1` (`UserAccount.level` default), and `getUserStat('level_reached')` returns it, so "Level 2" is always at 1/2 (ratio 0.5) and "Level 5" at 1/5. By the ranking rule, a new user's `next` is `[Level 2 (1/2), Level 5 (1/5)]`, not "2 easiest badges at 0" as AC3 says (D2).
3. **The "Social Butterfly" and "Popular" badges count friends in the legacy `FriendsModel`** (`getUserStat('friends_count')`), while `social.friends` counts accepted `FriendRequest` rows, as the contract says. The two can disagree on the same card (for example "3 friends" next to "Social Butterfly 0/1"). The ticket puts `FriendsModel` and badge criteria out of scope (D6).
4. **`getAllBadgesWithProgress` runs one stat query per badge:** 23 active badges give 23 queries plus 2, and `UserAccount.findByPk` repeats for the 6 game/level types. A per-call cache keyed by `criteriaType` brings it to at most 8 stat queries (one per distinct type) plus 2, whatever the number of badges. Nothing tests this function today, so AC4's "existing behaviour" test has to be written first, against the unchanged code.
5. **Converting local midnight to UTC already exists:** `localToInstant(dateStr, seconds, zone)` in `meetingSchedule.js` (D6KELE-23), DST-safe and tested through `nextOccurrence`, but private (D5). `localDate.js` has `localDateFor` and `weekStart` but no local→UTC helper.
6. **Timestamps are stored in UTC** (no Sequelize `timezone` option; noted in `dailyActivityBackfill.js`). Dates in raw SQL go through `bind`, not `replacements` (PR #8 finding).
7. **Chats:** `ChatModel.senderId/receiverId` are `VARCHAR` and indexed. v5 can create more than one chat for the same pair, so "most active partner" has to group by the *other person*, not by `chatId`. AI tutor chats are in a separate `AIChatModel`, so they're never counted. `MessageModel` has `senderId` and `chatId` indexes; there's no `createdAt` index, but both message queries filter through an indexed column first.
8. **Contract inconsistency (docs only):** the feature table (home-dashboard.md:19) lists `VideoCallInvite` + `MeetingModel` as the source of "calls/meetings this week", but the `SocialStats` type, the services table and the ticket all say `SUM(UserDailyActivity.callsCompleted)`. `callsCompleted` stays 0 until D6KELE-21 writes it.
9. **Consumers:** `recommendationService.loadFacts` reads `social.friends` and `milestones.next[].{badgeId, progress, goal, name}` and looks up `criteriaType` itself, so the contract shape is enough. `toPublicUser(row)` in `upcomingService.js` already builds `{ id, firstName, photo }`.

## Decisions

| # | Question | Options | Recommendation |
|---|---|---|---|
| D1 | Wiring depends on PR #13 (D6KELE-19), which is still open (finding 1) | (a) Build the two services and tests on this branch from `main`. Whichever of PR #13 and this PR merges second gets the wiring commit (two loaders plus a summary HTTP test). D6KELE-44 stays in In Review until the wiring is on `main` (updated 2026-10-29 after review). (b) Branch from `task/009-dashboard-summary` and open a stacked PR against it. (c) Leave the wiring for a follow-up ticket | **(a)**: the services don't depend on #13, the PR stays reviewable against `main`, and the wiring is about 2 lines. If #13 has merged by the time I finish, the wiring goes straight in |
| D2 | AC3's "new user gets 2 easiest badges at 0" can't happen because of level badges (finding 2) | (a) Apply the ranking rule as written: a new user gets `Level 2 (1/2)` and `Level 5 (1/5)`. Test that, and reword AC3 / the contract to "the 2 highest-ratio badges". (b) Measure level progress from level 1 (`progress = level − 1`, `goal = value − 1`), which would differ from what the Games page shows. (c) Leave level badges out of `next` | **(a)**: it follows the ticket's ranking rule, matches the Games page's numbers, and "Level 2, halfway there" is a reasonable first nudge. I'll update the contract line and tell the D6KELE-46 owner |
| D3 | Tie-breaks (the contract only gives the primary order) | `next`: ratio ↓, then `goal` ↑ (easier first), then `badgeId` ↑. `recent`: `earnedAt` ↓, then `badgeId` ↓. `mostActivePartner`: message count ↓, then most recent message ↓, then user id ↑ | **As listed**: the results are deterministic (so tests are stable), and on a tie "easiest" and "most recent" are what a user would expect |
| D4 | Who can be the most active partner? | (a) Anyone the user exchanged messages with in the last 30 days whose account still exists (not themselves). (b) Only current accepted friends | **(a)**: the contract says "most messages exchanged", and chats already require a connection in the app. A deleted or self chat is skipped |
| D5 | Local Monday 00:00 → UTC instant (finding 5) | (a) Export the existing `localToInstant` from `meetingSchedule.js` (add `export`, no behaviour change). (b) Move it and `offsetMs` into `localDate.js` and re-import it in `meetingSchedule.js`. (c) Write a second copy | **(a)**: a one-word change to a merged file, already DST-tested. (b) is tidier but touches D6KELE-23's file more than this ticket needs |
| D6 | Friends badge vs `social.friends` mismatch (finding 3) | (a) Leave it, note it in the PR, and propose a follow-up ticket (switch `friends_count` to `FriendRequest`). (b) Fix it in this PR | **(a)**: the ticket puts `FriendsModel` and badge criteria out of scope. The legacy `FriendsModel` question is already open from the PR #8 review |
| D7 | `next` can hold a badge whose goal is met but not yet awarded (badges are only awarded by `checkAndAwardBadges` after a game), which reads "1/1" (PR #19 review, 2026-10-29) | (a) Leave out badges with `currentProgress >= criteriaValue`. (b) Accept it and note it in the contract. (c) Award badges before reading (a write on a GET) | **(a)**, decided by the ticket owner 2026-10-29. Also keeps a legacy `FriendsModel` "Social Butterfly 1/1" off the card (D6) |

Small implementation details (my call, listed for the report):
- Query count for `getSocialStats`: the profile time zone plus four queries in parallel (friend count, messages this week, calls sum, most active partner with the partner's account joined in). Five in total, whatever the user's data.
- Pure shaping helpers (`shapeSocialStats`, `shapeDashboardMilestones(badges)`) are exported for unit tests. "No active badges → `{ recent: [], next: [] }`" is unit-tested there, so tests never touch the shared `Badge` table.
- `recent[].earnedAt` is returned as an ISO-8601 UTC string, like other timestamps in the summary.
- The `criteriaType` cache lives only for one call (a `Map` inside the function), so there's no cross-request state (AGENTS.md: no in-memory state).
- `messagesThisWeek` has no upper bound, so rows dated after now (clock skew) still count this week, the same choice `progressService` made.

## Files

| File | Change |
|---|---|
| `GG/Backend/src/Service/socialStatsService.js` | **New.** `getSocialStats(userId, { at })`, pure `shapeSocialStats`, `emptySocialStats()` |
| `GG/Backend/src/Service/milestoneService.js` | Add `getDashboardMilestones(userId)` and pure `shapeDashboardMilestones(badges)`. Add the per-call `criteriaType` cache in `getAllBadgesWithProgress` (output unchanged) |
| `GG/Backend/src/Service/meetingSchedule.js` | (D5) `export` on `localToInstant` only |
| `GG/Backend/src/Service/dashboardService.js` | (D1, after PR #13 merges) `social: getSocialStats`, `milestones: getDashboardMilestones` in `SECTION_LOADERS` |
| `GG/Backend/test/socialStatsService.test.js` | **New.** Unit tests for the shaping and the week boundary |
| `GG/Backend/test/socialStatsService.db.test.js` | **New.** DB tests (AC1, AC2) |
| `GG/Backend/test/milestoneService.test.js` | **New.** Unit tests for `shapeDashboardMilestones` (AC3, no active badges, tie-breaks) |
| `GG/Backend/test/milestoneService.db.test.js` | **New.** AC4 existing-behaviour test plus a query-count check, and AC3 through the DB |
| `docs/features/home-dashboard.md` | (D2) Reword the new-user line for milestones. (Finding 8) Fix the feature table's calls source |

No migrations planned (finding 7). If the load measurement shows a slow social query, I'll stop and ask before adding an index.

## Steps

1. **AC4 first.** Write `milestoneService.db.test.js`'s existing-behaviour test (seed a user with game stats, level, a `FriendsModel` row, a completed quest and two earned badges, then assert the full `getAllBadgesWithProgress` output) and **run it against the unchanged code**. Then add the cache, rerun it, and assert the query count drops (counted through Sequelize's `logging` hook).
2. **Milestones.** `shapeDashboardMilestones` + `getDashboardMilestones`. Unit tests: ≤ 3 recent newest first; next = top 2 by ratio with the D3 tie-breaks; earned badges never in `next`; new user → `Level 2`, `Level 5` (D2); no active badges → both empty; output keys exactly `badgeId, name, icon, tier, earnedAt` / `badgeId, name, icon, tier, progress, goal`. DB test: the same for a seeded user and a brand-new user.
3. **Social stats.** `socialStatsService.js` (+ D5 export). Unit tests: shaping, empty shape, the Monday boundary across DST. DB tests, with a user in `America/New_York` and `at` = a Monday morning:
   - `friends`: accepted as requester and as recipient count; pending / rejected / removed don't.
   - `messagesThisWeek`: Sunday 23:30 local isn't counted, Monday 00:30 local is; messages received don't count.
   - `callsAndMeetingsThisWeek`: last Sunday's `UserDailyActivity` row excluded, this week's summed.
   - `mostActivePartner`: both directions, across two chats with the same person; messages older than 30 days ignored; ties per D3; a deleted partner skipped; exact key set `id, firstName, photo`; `null` with no messages.
   - Each count is also checked against a hand-written SQL query on the same seed (AC1).
4. **Wiring** (D1), once PR #13 is on `main`: the two loaders, and an HTTP test that `GET /api/dashboard/summary` returns real `social` / `milestones` for a seeded user and the empty shapes for a new user. Re-run PR #13's load seed (`--measure`) and report the timing.
5. **Docs** (D2, finding 8) and verification.

## Tests and verification

- `cd GG/Backend && npm run verify` with a fresh MySQL 8 in Docker (sample data imported, `npm run migrate`), and without a DB (DB suites skip). `npm run lint`: no new findings.
- Each AC mapped to a named test in the PR description.
- No frontend changes, so no browser check. D6KELE-46 consumes the data.

## Implementation notes (2026-10-28)

- **The v5 import's `ChatModel` differs from the model and `schema.mysql.sql`.** In `database-import-all-in-one.sql` (what CI and dev use), `senderId/receiverId` are `INT` with foreign keys to `useraccount`, and `MessageModel`'s foreign keys don't cascade (`NO ACTION`). The model and `schema.mysql.sql` say `VARCHAR` with no foreign keys. The partner query compares against a text constant and casts the partner id once, so it works on both. I ran the social DB tests against both schemas: 9/9 each. Tests delete messages before chats. Under the v5 import a chat with a deleted account can't exist (the foreign keys block the delete), so "deleted partner" is covered by the `useraccount` join rather than a test.
- **Measured query counts:** `getAllBadgesWithProgress` went from 25 to 10 queries (2 + 8 criteria types) for 23 active badges, with identical output (AC4 test written and passed against the unchanged code first). `getSocialStats` uses exactly 5 (DB test).
- **Pre-existing flaky test (not changed here):** `questRewards.http.test.js` › "an individual quest pays its XP once" can get a 500 when `recommendationService.db.test.js` deletes its active individual quests while `POST /api/quests/user/increment` is writing progress rows for every active individual quest (FK error on `UserQuestProgress.questId`). Both files are on `main`. The two new DB test files change the parallel timing: it failed in 3 of 6 full runs on this branch and 0 of 2 on `main`; alone, or paired with either new file, it passes. Fix belongs to those tests' owners (e.g. the recommendation test could create its quests with a `gameType` that `user/increment` never sends, or the route could skip quests that vanish).
- **Wiring (D1):** PR #13 is still open, so the wiring isn't on this branch; it lands in whichever of the two PRs merges second. I verified it in a throwaway combination of PR #13 + this branch: PR #13's full suite passes 324/324 (1 skipped) after updating its two stub tests (a new user's `milestones.next` is Level 2/Level 5, and with only two rule cards the fill now adds the Level 2 badge card), plus a new end-to-end test (real friend, message and badge through `GET /api/dashboard/summary`, no `find-partner` once the user has a friend, no private fields). Load check with all of this wired: p50 15 ms, p95 22 ms, max 57 ms over 90 requests (1,000 seeded users; budget 2 s). The patch is ready to apply once PR #13 merges.

## Review changes (2026-10-29, PR #19)

- **D7:** `next` now skips met but unawarded badges. The seeded DB test's `next` changed from two 1/1 badges to `Level 10 (6/10)` and `Vocab Builder (3/10)`, and a unit test covers the rule. A new user's `next` is unchanged (Level 2 1/2, Level 5 1/5).
- **D1** reworded to match the PR description (merge order doesn't matter; the ticket stays In Review until the wiring is on `main`).
- **Contract:** says self-chat messages still count toward `messagesThisWeek` (only the partner ranking skips them), so the two rules are stated rather than silently different.
- **Left for a follow-up:** one `UserAccount` load per `getAllBadgesWithProgress` call (10 → about 5 queries), the `questRewards` test race, and the D6 friends-badge source.

## Risks

- **PR #13 merge timing** (D1): if it slips, this PR either waits for the wiring commit or merges without it, and someone wires it later.
- **`FriendsModel` vs `FriendRequest`** (D6): user-visible inconsistency until a follow-up ticket fixes the badge.
- **`callsCompleted` is 0 until D6KELE-21**, so `callsAndMeetingsThisWeek` reads 0 for everyone for now. That's expected and in the ticket.
