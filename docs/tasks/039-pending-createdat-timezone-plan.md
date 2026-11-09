# Plan — Task 039: pending createdAt time-zone offset (D6KELE-70)

Status: **agent-proposed; D1–D3 decided by the ticket owner, Ryan Walker, 2026-11-09 (D1a make the pool UTC; D2a leave old rows; D3a owner runs the production checks). Plan approved.**

## Root cause

**The backend talks to MySQL through two clients that disagree on the time zone. The friend request's `createdAt` is written by one and read by the other.**

| | Sequelize (`src/models/index.js`) | Legacy mysql2 `pool` (`src/config/connectDB.js`) |
|---|---|---|
| MySQL session `time_zone` | `+00:00` (Sequelize sets it on connect) | `SYSTEM` (the server's zone; never set) |
| SQL `NOW()` | UTC | server local time |
| DATETIME → JS `Date` | read as UTC | read as **Node's local zone** (mysql2 default `timezone: 'local'`) |

Probed on the dev stack (Node in `America/New_York`, MySQL container on UTC): the Sequelize session reports `+00:00`, the pool session `SYSTEM`. The same `NOW()` read back through the pool came out as `23:57Z` when the real time was `18:57Z`.

- `addTrueFriend` (`APIController.js:820–850`) creates the `FriendRequest` through the **pool** with `createdAt = NOW()`. On the production host (MySQL `SYSTEM` = EST, presumably), that stores the EST wall clock `00:26`.
- `upcomingService.fetchPending` reads it through **Sequelize**, which takes `00:26` as UTC, i.e. `2026-11-03T19:26-05:00`: exactly the 5-hour shift.
- The activity feed was right because `ActivityEvent` rows are written and read by Sequelize (JS `Date` → UTC both ways).
- The ticket's guess (`raw: true` skips conversion) is **not** the cause: Sequelize parses DATETIMEs through its connection's `typeCast` for raw and non-raw queries alike. Challenges and team invites in the same list are created by Sequelize, so they're right.

**The other direction is broken too:** the pool reads every Sequelize-written DATETIME in Node's local zone. That's wrong whenever Node's zone isn't UTC. In production it's only consistent because MySQL and Node share the host's zone for pool-to-pool round trips.

**Pool writers of dates:** 12 `NOW()` calls, all in `APIController.js`, all on `FriendRequest`:
- `addTrueFriend`: `createdAt`, `updatedAt`;
- `removeTrueFriend`: `respondedAt`, `blockedUntil = NOW() + 24h`, `createdAt`, `updatedAt`.

**Pool readers of dates that matter:**
- `addTrueFriend`'s re-add cooldown check: `new Date(existing.blockedUntil) > new Date()`.
- `getFriendRequests`: `createdAt`, shown on My Partners.
- `meetingController`'s legacy fallback: `created_at`.

**AC3 — meetings, streaks:** unaffected. Meeting `startsAt`/`endsAt` are built in JS from `TIME` columns (`day_of_week`, `start_time`) plus the viewer's zone (`meetingSchedule.nextOccurrence`). The driver never converts `TIME` values. Streak and daily-activity dates are `DATEONLY` values computed in the user's zone and written by Sequelize.

**Production values (AC1)**, run read-only in phpMyAdmin by the ticket owner on 2026-11-09:

| Check | Production |
|---|---|
| `@@global.time_zone` / `@@session.time_zone` | `SYSTEM` / `SYSTEM` |
| `@@system_time_zone` | `EST` |
| `NOW()` / `UTC_TIMESTAMP()` / difference | `2026-11-09 14:24:46` / `19:24:46` / **−05:00** |
| `UserProfile.default_time_zone` for user 97 | `America/New_York` |
| Newest 5 `FriendRequest.createdAt` (pool `NOW()`) vs their `ActivityEvent.createdAt` (Sequelize, UTC) | **−05:00:00 on every row** (ids 405–409, 2026-11-04) |

The pool session uses the server's zone (EST), so the same instant is stored 5 hours apart depending on which client wrote it. The smoke test's `2026-11-03T19:26:04-05:00` is the EST wall clock `00:26:04` read as UTC and shown in user 97's `America/New_York` zone. The optional Node `TZ` check wasn't run: with `timezone: 'Z'`, the Node process zone no longer affects pool reads.

## Decisions

| # | Question | Options | Recommendation |
|---|---|---|---|
| D1 | Where to fix it | (a) **Make the pool UTC, like Sequelize.** In `connectDB.js`: mysql2 `timezone: 'Z'`, plus `SET time_zone = '+00:00'` on every new pool connection. All 12 `NOW()` writes and every pool date read/write then match Sequelize. (b) **Narrow:** swap the 12 `NOW()` for `UTC_TIMESTAMP()`, and move the cooldown comparison into SQL (`blockedUntil > UTC_TIMESTAMP()`). Pool reads stay in Node's local zone | **(a)**. It fixes the root cause (two conventions) in about 10 lines in one file, and covers future pool code too. (b) leaves `getFriendRequests` and any other pool date read wrong whenever Node isn't on UTC (it already is wrong in dev) |
| D2 | Rows already written in server-local time (pool `NOW()` before this fix) | (a) Leave them. After the fix, they read about 5 h early everywhere (Up next already does, and My Partners would join it). A cooldown in progress at deploy time ends up to 5 h early. (b) A migration that shifts `FriendRequest.createdAt` by the production offset | **(a)**. Only `FriendRequest` is affected, and only the timestamp of requests sent before the deploy. A DST-correct shift needs MySQL's tz tables or a hard-coded offset, which is risky for little gain. I'll note it in the PR |
| D3 | AC1 needs the production `time_zone` values, and I can't reach production | (a) You run these read-only checks on the Plesk host and paste the output; I add them to the plan and PR. (b) Open the PR with the dev values and "prod: TODO", then fill them in before merge | **(a)** if you can do it now; otherwise (b) |

D3 checks (read-only):
```sql
SELECT @@global.time_zone, @@session.time_zone, @@system_time_zone, NOW(), UTC_TIMESTAMP();
SELECT id, default_time_zone FROM UserProfile WHERE id = 97;
```
and, on the host, `node -e "console.log(Intl.DateTimeFormat().resolvedOptions().timeZone, new Date().toString())"`.

## Implementation (after approval, D1a)

`GG/Backend/src/config/connectDB.js` (mysql branch only; the Postgres branch is dev-only and unchanged):
- `createPool({ …, timezone: 'Z' })`: JS `Date` ↔ DATETIME as UTC, the same as Sequelize.
- `pool.pool.on('connection', (conn) => conn.query("SET time_zone = '+00:00'"))`, so `NOW()` is UTC. mysql2 emits `connection` once per new physical connection, before it's handed out.

No other source change. The 12 `NOW()` calls stay as they are, and become correct.

## Tests

`GG/Backend/test/connectDB.db.test.js` (new, DB-gated). It sets `process.env.TZ = 'America/New_York'` before importing anything, so it fails on the old code whatever zone the machine is in:
- a pool connection's `@@session.time_zone` is `+00:00`;
- the pool's `NOW()` read through the pool is within 5 s of `Date.now()`;
- a `Date` written through Sequelize reads back equal through the pool, and the reverse.

`GG/Backend/test/pendingCreatedAt.http.test.js` (new, instead of extending `upcomingService.db.test.js`, because it needs the HTTP app; AC2):
- send a real friend request through the pool path. `addTrueFriend` is the only `NOW()` writer, so this calls the controller over HTTP, as the existing HTTP tests do, or calls the same SQL through `pool`. I'll use the HTTP route.
- Give the recipient `default_time_zone = 'America/New_York'`.
- Then `getUpcoming(recipient)`: the item's `createdAt` parses to within 5 s of now and ends in `-05:00`.

Each new test is run against the old code first to confirm it fails.

## Verification

- `cd GG/Backend && npm run verify`, `npm run lint`, and `npm test` with `DB_HOST` set (all DB/HTTP tests, since every pool user is affected).
- Manual: on the dev stack, send a friend request between two throwaway users, then check the recipient's `GET /api/dashboard/summary` and My Partners: the times match the clock.
- No migration.

## Risks

- **Every pool date read changes interpretation** from Node-local to UTC. In production (Node on EST), pool reads of rows written by the pool before the deploy move by 5 h (D2). Reads of Sequelize-written rows become correct.
- `SET time_zone` runs once per new connection (pool of 10). That's negligible.
- Plesk/Passenger may run several Node processes; each has its own pool and runs the same setup, so they all behave the same.

## Results (2026-11-09)

Implemented as planned (D1a). The only source change is `src/config/connectDB.js`: `timezone: 'Z'`, and `SET time_zone = '+00:00'` on each new pool connection.

**Tests, dev DB:**

- **`connectDB.db.test.js`** (4 tests; process `TZ=America/New_York`): every pool session is `+00:00`, the pool's `NOW()` is the real time, and DATETIMEs are read and written as UTC.
  - Old code: **all 4 fail**.
  - Fixed: all 4 pass.
- **`pendingCreatedAt.http.test.js`** (AC2): `POST /api/v1/addTrueFriend`, then `getUpcoming` for a recipient in `America/New_York`.
  - Old code with the dev MySQL on UTC: passes, because the bug needs a non-UTC server.
  - Old code with the **local docker DB's global `time_zone` set to `-05:00`** to mimic production: **fails** with `createdAt 2026-11-09T09:27:11-05:00 is -300 min from the real time`. That's the production bug.
  - Fixed: passes with the DB on UTC and on `-05:00`.
  - The DB's global zone was restored to `SYSTEM` after each run.
- **Full suite with `DB_HOST`, on a fully migrated dev DB:** **671/671 pass** on the branch.
  - An earlier run reported 663/671 on the branch and 659/671 on `main`'s code, with no failure occurring only on the branch. Those failures were AI Tutor DB tests plus the known flaky quest-XP race. They came from my local DB, not this change.
  - The cause: my running dev server's `sequelize.sync()` had created the tutor tables before migrations 30/31 could run (see `development.md` → migrations order).
  - After dropping the sync-created tables on the local DB and running `npm run migrate`, so that 30 and 31 applied, the suite passes in full.
- `npm run verify` (no DB): 536/536. `npm run lint`: clean.
- **AC3:** the `upcomingService` meeting tests pass on the branch. Meeting `startsAt`/`endsAt` come from `TIME` columns plus the viewer's zone, so the driver's zone never touches them.

**Not run:** a manual browser check of Up next. The HTTP test exercises the same request → dashboard path end to end, and it was confirmed to fail without the fix under a production-like server zone.

**Deploy note:** no migration. Requests sent before the deploy keep their EST `createdAt` and read 5 h early (D2). After the deploy, My Partners' request times (read through the pool) show those old rows 5 h early too.
