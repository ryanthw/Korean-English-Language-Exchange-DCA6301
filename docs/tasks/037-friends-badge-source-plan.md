# Plan — Task 037: friends badges count FriendRequest (D6KELE-55)

Status: **agent-proposed; D1–D4 decided by the ticket owner, Ryan Walker, 2026-11-09 (D1, D2, D4 as recommended; D3 option (b), include award-on-accept; D3a as recommended, with pop-ups split into D6KELE-76). Plan approved 2026-11-09.**

> **Superseded in review (2026-11-09/11):** D2 is now a backfill migration (R1), and accept awards **friends badges only** (R2). Sections below that say "no backfill", "no migration", "run the drift query at deploy" or "awards every met badge" describe the first version; see "Review fixes" and "Self re-review fixes" at the end for what ships.

Numbered 037 because PR #43 (D6KELE-57) already uses 036. PR #43 also edits `getUserStat`; see "Merge with PR #43" below.

## Findings

1. `getUserStat('friends_count')` (`milestoneService.js:71`) counts **every** `FriendsModel` row with the user on either side, ignoring `FriendsModel.status`. `getSocialStats` (`socialStatsService.js:97`) counts `FriendRequest` rows with `status = 'accepted'`, the user as `requesterId` or `recipientId`.
2. **How the two tables drift.** `acceptFriendRequest` writes both tables in one transaction, so new friendships agree. Removing a friend deletes the `FriendsModel` row and flips the `FriendRequest` to `removed`, so they agree there too. Drift can only come from rows written before `FriendRequest` existed (migration 16 created it with **no backfill**) or rows written by hand / other tools.
3. **Measured drift: none in the data we can see.** Dev DB: 1 `FriendsModel` row, 1 accepted `FriendRequest`, 0 rows in either table without a match in the other. The v5 dumps (`database-dump.sql`, `database-import-all-in-one.sql`) contain the same single pair in both tables. Production is unmeasured.
4. Two dev users already hold a friends badge (`UserBadge` rows); none would lose progress under the new count.
5. Badges are only awarded by `checkAndAwardBadges`, which runs after a game (and `POST /badges/user/:id/check`, which the frontend never calls). So accepting a friend request doesn't award "Social Butterfly" until the user's next game. Task 015 D7 already hides met-but-unawarded badges from the dashboard's `next`, so this is a delay, not a wrong number.
6. Other legacy `FriendsModel` readers (friends list, leaderboard, discover exclusion, postcards, `scheduleMeeting` MCP tool, challenges) are untouched: out of scope.

## Decisions

| # | Question | Options | Recommendation |
|---|---|---|---|
| D1 | Users who earned a friends badge from `FriendsModel` rows that `FriendRequest` doesn't back | (a) Keep the `UserBadge` row. Progress may read below the goal for an earned badge (e.g. earned, 0/1). (b) Revoke via a migration that deletes unbacked friends-badge `UserBadge` rows | **(a)**, as the ticket suggests. Badges are never revoked anywhere else (removing a friend doesn't revoke either), and finding 3 suggests the case doesn't occur. The Achievements page already shows `earned` independently of progress |
| D2 | Backfill `FriendRequest` from `FriendsModel` for pre-FriendRequest friendships | (a) No backfill; run a read-only drift count on production during the Sprint 2 deploy (D6KELE-68) and open a ticket if it's non-zero. (b) A migration that inserts an accepted `FriendRequest` for each unbacked `FriendsModel` pair | Recommended (a). **Superseded by R1: (b), migration 34** |
| D3 | Award friends badges when a request is accepted (call `checkAndAwardBadges` for both users in `acceptFriendRequest`) | (a) Out of scope; note as a follow-up. (b) Include it here | Recommended (a). **Decided (b)** by the owner, 2026-11-09 |
| D3a | What the accept response says about new badges | (a) No response change: badges are awarded silently, and `checkAndAwardBadges` already records a `badge_earned` activity event for each user. (b) Add `newBadges` for the accepting user to the 200 body so the frontend could toast it | **(a)**, decided by the owner 2026-11-09. Pop-ups for badges earned on accept are follow-up **D6KELE-76** |
| D4 | One shared helper vs. two copies of the count | (a) Export `countFriends(userId, options)` from `socialStatsService.js` and call it from both services. (b) Duplicate the `FriendRequest.count` in `milestoneService.js` | **(a)**. The ticket's point is that the two numbers must match; one query guarantees it. `milestoneService` already imports nothing from `socialStatsService`, and there's no cycle (`socialStatsService` doesn't import `milestoneService`) |

## Implementation (after approval)

### Step 1 — Count friends from FriendRequest

- `GG/Backend/src/Service/socialStatsService.js`: add and export
  `countFriends(userId)` → `db.FriendRequest.count({ where: { status: 'accepted', [Op.or]: [{ requesterId: userId }, { recipientId: userId }] } })`; use it in `getSocialStats` (same query as today, so `social.friends` is unchanged).
- `GG/Backend/src/Service/milestoneService.js`: `case 'friends_count': return await countFriends(userId);` (drop the `db.FriendsModel` guard). Badge definitions and descriptions are unchanged.

No schema or frontend change, and no endpoint shape change. `GET /badges/user/:id/all`, `POST /badges/user/:id/check` and the dashboard's `milestones` section change only in the friends progress value.

### Step 2 — Award badges on accept (D3)

_First version. After review (R2), accept calls `awardFriendsBadges`, which checks only `friends_count` badges for both users at once._

- `GG/Backend/src/Service/milestoneService.js`: add and export
  `awardBadgesSafely(userIds, award = checkAndAwardBadges)`. It calls `award` for each id in turn and catches and logs (`console.warn`) any error, so a badge failure never fails the accept. The injectable `award` lets a unit test cover the failure path (docs/development.md → writing testable code).
- `GG/Backend/src/controller/APIController.js` `acceptFriendRequest`: after the transaction commits (so the new accepted row is visible), `await awardBadgesSafely([request.requesterId, request.recipientId])`, then return the same 200 `{ message }` as today (D3a).
- This also covers the dashboard's inline Accept (D6KELE-51), which uses the same endpoint.
- Note: `checkAndAwardBadges` awards **every** met badge, not only friends badges, so a user whose level already met "Level 5" gets it on accept too. That is the same as after a game.
- Cost: `checkAndAwardBadges` runs about one query per active badge for each user (~2 × 27 small queries) on accept. Accepted by the owner 2026-11-09 as fine for a rare action, as is the side effect above (in practice few badges should be met but unawarded at accept time). A per-call stat cache like task 015's is a possible follow-up, not part of this ticket.

### Tests (same commit as each step)

`GG/Backend/test/milestoneService.db.test.js`:
- Seed the user's 2 friends as **accepted `FriendRequest`** rows instead of `FriendsModel` rows (the existing `STATS.friends_count: 2` expectation and the D7 `next` expectations stay the same).
- New `describe('friends_count (D6KELE-55)')`, seeding another user with:
  - 1 accepted request where the user is requester, 1 where the user is recipient → counts 2;
  - 1 each of pending, rejected, cancelled, removed → not counted;
  - 1 `FriendsModel` row with no `FriendRequest` → not counted (AC2).
  - Assert the `friends_count` badges' `currentProgress` equals `(await getSocialStats(user.id)).friends` (AC1), and equals 2.
  - A user with an earned "Social Butterfly" `UserBadge` and no accepted requests: `earned: true`, `currentProgress: 0` (D1a, AC3).
- Query-count test unchanged (still one query per criteria type).

Step 2:
- `GG/Backend/test/milestoneService.test.js` (unit, no DB): `awardBadgesSafely` calls `award` once per id in order; when `award` throws for the first id, it still calls it for the second and resolves.
- `GG/Backend/test/friendAcceptBadges.http.test.js` (HTTP, DB-gated, same setup as `questRewards.http.test.js`): two new users with no friends; requester sends a request, recipient accepts via `PUT /api/v1/friendRequests/:id/accept` → 200 with the unchanged body; both users now have a "Social Butterfly" `UserBadge` and a `badge_earned` `ActivityEvent`. Rejecting a request awards nothing.

`GG/Backend/test/socialStatsService.db.test.js`: unchanged; it already checks `friends` against raw SQL and continues to pass through `countFriends`.

### Verification

- `cd GG/Backend && npm run verify` and `npm run lint`.
- Manual: with both servers running, accept a friend request between two fresh users and check the Achievements page and the dashboard activity feed for both (EN and KO).
- DB tests with `DB_HOST` set against the docker dev DB (`milestoneService`, `socialStatsService`, `dashboardService` DB tests).
- No migration, so no migrate / undo run. _(Superseded: migration 34, R1.)_

## Follow-ups to note in the PR

- ~~The Sprint 2 deploy (D6KELE-68) should run the drift query below (D2).~~ Superseded by R1: `npm run migrate` runs migration 34 at deploy; check its log line (rows added, pairs left alone).
- D6KELE-76: return `newBadges` from accept and show the badge pop-up (D3a).

## Risks

- _Superseded by R1 (migration 34 backfills the drift; the query is still a useful check after the deploy)._ **Production drift** (D2): if production has `FriendsModel`-only friendships, those users' friends-badge progress drops (badges they've earned stay, D1). Read-only check for the deploy:
  ```sql
  SELECT COUNT(*) FROM FriendsModel f
   WHERE NOT EXISTS (SELECT 1 FROM FriendRequest r
                      WHERE r.pairUser1Id = LEAST(f.user1_ID, f.user2_ID)
                        AND r.pairUser2Id = GREATEST(f.user1_ID, f.user2_ID)
                        AND r.status = 'accepted');
  ```
- The friends list (`getTrueFriendsList`) still reads `FriendsModel`, so a drifted user could see a friend in their list but not in the badge count. Out of scope; the drift query above tells us if it matters.

## Results (2026-11-09)

Implemented as planned in two commits: `Count friends badges from accepted FriendRequest rows` (step 1) and `Award badges when a friend request is accepted` (step 2). The step 2 commit also updates `features/home-dashboard.md` → Milestones ranking ("awards run after a game or an accepted friend request").

Run against the docker dev DB (`DB_HOST=127.0.0.1`):

- `node --test` on `milestoneService.db.test.js`, `socialStatsService.db.test.js`, `dashboardService.db.test.js`: 21/21 pass.
- The new step 1 tests fail against the old `FriendsModel` code (3 failures), and the new accept test fails without the controller change (1 failure). Both pass with the change.
- `npm test` with `DB_HOST` set (all DB and HTTP tests): 610/610 pass.
- `npm run verify` (no DB; DB tests skip themselves): 497/497 pass.
- `npm run lint`: no errors or warnings.
- Local setup note: `npm run verify` first failed in `llmGateway` with `Cannot find package '@google/genai'`. That package came in with task 025's merge, and my local `node_modules` was older. `npm ci` fixed it; no code change.

**Not run:**

- The manual browser check of accepting a friend and seeing the badge on the Achievements page and in the activity feed. This is a backend-only change, and the HTTP test covers the badge row and the activity event.
- No migration, so no migrate or undo run.
- The production drift query (D2) belongs to the Sprint 2 deploy (D6KELE-68). _(Superseded by R1.)_

Dev drift check: 1 `FriendsModel` row and 1 accepted `FriendRequest`, both for the same pair. 0 rows in either table without a match in the other. The 2 users holding "Social Butterfly" have 1 friend in each table.

## Merge with PR #43 (D6KELE-57)

PR #43 also changes `milestoneService.js` and `milestoneService.test.js`, and the two PRs conflict there. Whichever merges second resolves it like this:

- `getUserStat`: keep #43's structure (`ACCOUNT_CRITERIA` / `statFromAccount` / `loadAccount`). Keep this PR's `case 'friends_count': return await countFriends(userId);` and remove the `const { Op } = await import('sequelize');` line, which nothing uses once the `FriendsModel` count is gone.
- `milestoneService.test.js`: keep both new `describe` blocks and both names in the import.

## Review fixes (PR #44, 2026-11-09)

Review by brocks23 (changes requested). R1–R3 decided by the ticket owner, Ryan Walker, 2026-11-09.

| # | Comment | Decision / fix |
|---|---|---|
| R1 (blocker) | Badge count reads FriendRequest, friends list reads FriendsModel; migration 16 had no backfill | **Decided: backfill migration now** (replaces D2a). `34backfill-FriendRequest-from-FriendsModel.cjs` adds an accepted `FriendRequest` for each accepted, non-self `FriendsModel` pair whose users both exist and that has **no** `FriendRequest` row in any status. The requester is `FriendsModel.requester_id` when it's one of the pair, otherwise the lower id. A pair that already has a non-accepted row can't get a second one (unique pair key) and is left alone; `up` logs how many. Data only, so `schema.mysql.sql` is unchanged |
| R2 | Accept latency (~54 sequential queries) | **Decided: friends badges only, both users at once.** `checkAndAwardBadges(userId, { criteriaTypes })` limits the check; the new `awardFriendsBadges(userIds)` passes `['friends_count']`; `awardBadgesSafely` runs the users with `Promise.all` |
| R3 | Accept awards unrelated met badges | Fixed by R2. The comment's second point (other routes creating accepted requests) doesn't apply: `acceptFriendRequest` is the only code that sets `FriendRequest.status = 'accepted'` |
| R4 | Failed awards never retried; only `err.message` logged | **Decided: log the full error + follow-up ticket** for a retry trigger. `awardBadgesSafely` logs the `Error` (with stack). The dashboard already hides met-but-unawarded badges (task 015 D7), so no wrong number is shown |
| R5 | Missing tests | Added (below) |
| R6 | `countFriends` in a dashboard module | Moved to `Service/friendQueries.js`; both services import it from there |

**`down` and its limit.** Backfilled rows have `respondedAt` and `lastActionBy` NULL; accepting in the app always sets both. `down` deletes accepted rows with both NULL whose pair is still in `FriendsModel`. A row made outside the app (by hand, a dump) that matches the same shape is removed too; on the dev DB that was only a hand-inserted test row, which `up` then re-added.

### Results (2026-11-09)

- New tests: `milestoneService.test.js` — both users start before either finishes; the full `Error` is logged. `friendAcceptBadges.http.test.js` — a level-5 user gets only Social Butterfly on accept; a user already holding it gets no second badge or event, and a repeated accept is a 400 that awards nothing; a badge failure (stubbed `Badge.findAll`) still returns 200 with the request accepted.
- Against the old code, the friends-only and both `awardBadgesSafely` tests fail; the held-badge and failure tests pass on both (regression guards).
- Migration on the docker dev DB, with one `FriendsModel`-only pair added as a fixture: `up` inserted the pair (requester from `requester_id`), drift query 0; `db:migrate:undo --name 34backfill-FriendRequest-from-FriendsModel.cjs` removed it; `up` again re-added it. Fixture removed afterwards.
- `DB_HOST=127.0.0.1`: friendAccept + milestone + socialStats + dashboard tests 26/26. `npm run verify` 497/497. `npm run lint` clean.
- Full `npm test` with `DB_HOST`: 612/613. The failure is `questRewards.http.test.js` "a team quest adds its XP to the team once" (FK error); it passes alone, on this branch and with the changes stashed. It's the cross-file race fixed by PR #42 (D6KELE-56).
- **Not run:** the production drift count (the migration now handles it at deploy; its log line reports the numbers).

### Merge with `main` after PR #43 (2026-11-10)

Resolved as described in "Merge with PR #43": #43's `ACCOUNT_CRITERIA` structure kept, `friends_count` uses `countFriends`, the unused `Op` import dropped; both test `describe` blocks and imports kept. After the merge: `npm run verify` 558/558, lint clean, the four related DB/HTTP files 26/26, full `npm test` with `DB_HOST` 699/700 (the failure is again `questRewards.http.test.js`, which passes alone; PR #42).

## Self re-review fixes (2026-11-11)

A second review (`/code-review`, `/security-review`, plus checking each finding against the code) before merge. Security: no findings.

| # | Finding | Fix |
|---|---|---|
| S1 | The plan and PR description still said "no backfill", "no migration" and "accept awards every met badge" | Superseded sections marked above; PR description rewritten |
| S2 | Migration 34 had no automated test, and the description didn't say why (`docs/development.md`) | New `test/backfillFriendRequest.db.test.js`: requester from `requester_id`; a higher-id-first legacy row is sorted and the lower id becomes requester; pairs with a `removed` or accepted `FriendRequest` are left alone; pending legacy rows are ignored; `down` removes only the backfilled rows. Fixtures, `up` and `down` run in one transaction that is rolled back, so the migration's table-wide statements never change shared dev/CI data |
| S3 | `shapeDashboardMilestones` comment said badges are only awarded after a game | Updated |
| S4 | Tests replaced `db.Badge.findAll` / `console.warn` by hand | `t.mock.method` (restored automatically) |

**Known limits (accepted, not fixed here):**

- A `FriendsModel` pair whose `FriendRequest` row is pending, rejected, cancelled or removed is left alone (unique pair key); `up` logs how many. Measure on production from that log line.
- `down` recognises backfilled rows by shape (accepted, `respondedAt` and `lastActionBy` NULL). An accepted row made outside the app with that shape would be removed too.
- Backfilled friendships don't award friends badges until the user's next game or accepted request (same follow-up as R4). The dashboard hides met-but-unawarded badges (task 015 D7).
- A legacy `FriendsModel` row stored higher id first can't be removed by `removeTrueFriend` (it deletes the sorted pair only). That bug predates this task; after the backfill such a friend also counts in the badge and dashboard count, which at least matches the friends list.
- Dismissed: "migration 34 runs before `add-friend-request-status`". The supported setup (import `database-import-all-in-one.sql`, then migrate) already has those columns and records that migration; CI runs exactly this.

### Results (2026-11-11)

- `npm run verify` 558/558. `npm run lint` clean.
- `DB_HOST=127.0.0.1`: the new migration test 5/5; friendAccept + milestone + socialStats + dashboard + migration tests 81/81.
- The migration test fails when the requester choice is broken in the migration (checked, then reverted).
- Full `npm test` with `DB_HOST`: 704/705. The failure is again `questRewards.http.test.js` (passes alone; PR #42).
