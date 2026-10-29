# Task 009 plan — Dashboard summary endpoint and profile section (backend)

Status: **agent-proposed; D1–D6 decided by the ticket owner, Davis Ryan, 2026-10-26 (all as recommended).**

Task: [009-dashboard-summary.md](009-dashboard-summary.md) · Jira D6KELE-19

## What the code does today (findings)

1. **More sections exist than the ticket expected.** Since the ticket was written, D6KELE-23 (PR #10) merged `upcomingService.getUpcoming`, and PR #10 asks this ticket to wire it. Ready on `main`: `getLearningProgress` and `getTrends` (`progressService.js`), `getUpcoming`, `getRecommendations`. Not built yet (no service or open PR): `streak` (D6KELE-21), `social` and `milestones` (D6KELE-44), `activity` (D6KELE-49).
2. **The router and controller exist** (PR #8): `dashboardRoutes.js` has only the dismiss route, mounted at `/api/dashboard` in `api.js:222`; `homeDashboardController.js` has only `dismissRecommendation`. `app.js` already applies `requireAuth` to `/api` and the origin check to POSTs.
3. **`dashboardService.js` is the v5 file** with `handleUserDashBoard` (account name/email + profile fields), used by the v5 `GET /api/v1/dashboard/:userId` (`api.js:158`) and the legacy `POST /Dashboard` (`web.js:31`, through `dashBoardController.js`). **No frontend code calls `/api/v1/dashboard`** (grep). On `main` that route has no identity guard, so any logged-in user can read any user's email through it (PR #6 adds a guard but hasn't merged). The `/api/v1/meta` listing (`api.js:187`) still advertises it.
4. **`progressService.normalizeRange`** already maps anything other than `7d|30d|all` to `30d`, and `getTrends` returns 30 zero points ending today for a user with no activity, which is the contract's empty `trends`. `getLearningProgress` gives `level 1, xp 0, xpPerLevel 500` for a new user.
5. **Contract conflict: a brand-new user's `recommendations` aren't `[]`.** The contract's "Empty shapes" block lists `recommendations: []`, but PR #8's rules give a new user `find-partner` (no friends; and while `social` is stubbed, every user) and `play-today` (no game today), plus a quest card whenever an active individual quest exists (rule 8; the sample DB has some, found when the test first ran). AC1 says to test a new user against the empty shape, so the test needs a decision (D2).
6. **`trends`' empty shape depends on today's date**, so it can't be a constant. `EMPTY_SECTIONS` needs to build fresh values per call.
7. **Repeated time-zone lookups.** `getTrends`, `getUpcoming` and `getRecommendations` each read `UserProfile.default_time_zone`, so the summary reads it 3 times. Removing that needs signature changes in other tickets' services, so it's a follow-up only if the load check (AC6) shows it matters.
8. **AC7 is testable through real endpoints:** `POST /api/games/submit` records `gamesCompleted` in `UserDailyActivity` (`gameRoutes.js:169`), which is what removes `play-today`.
9. **Test pattern to reuse:** `dashboardRecommendations.http.test.js` (`createApp()` + a seeded `MemoryStore` session, DB cases skipped without `DB_HOST`).

## Decisions

| # | Question | Options | Recommendation |
|---|---|---|---|
| D1 | `upcoming`: the ticket says stub, but D6KELE-23 has merged | (a) Wire `getUpcoming` now. (b) Leave it stubbed and let D6KELE-23's owner wire it | **(a)**: the contract says each section is wired once its ticket merges, and PR #10 asks this ticket to do it |
| D2 | AC1's "brand-new user = empty shape" vs a new user's real recommendations (finding 5) | (a) Test every section of a new user against the contract types, with `recommendations` checked as exactly what the rules give (`find-partner`, `play-today`, and a quest card while quests are active), and add one line to the contract's "Empty shapes" saying recommendations still apply. (b) Return `[]` for a new user to match the block literally. (c) Keep the contract as is and only check that recommendations is an array | **(a)**: the fill and AC5 behaviour are owner decisions from task 005; returning `[]` would hide the "Play a game" nudge a new user most needs. One contract line, and I'll tell the D6KELE-47/48 owners |
| D3 | The v5 `GET /api/v1/dashboard/:userId` (finding 3) | (a) Remove the route and its `/meta` entry, keep `handleUserDashBoard` (the legacy `POST /Dashboard` still uses it; *both gone after the PR #13 review, see below*), and tell Ryan, since PR #6 edits that line. (b) Leave it and note it | **(a)**: nothing calls it, it's replaced by `/summary`, and it closes an email leak on `main`. PR #6's change to that line becomes a trivial conflict |
| D4 | AC6 (≤ 2 s) says "once all sections are wired", but 4 of 9 are still stubs | (a) Write the seed script now, measure what's wired now, report it in the PR, and leave a note on the ticket to re-measure when the last section lands. (b) Write the script now and measure later. (c) Move the script and measurement to a separate ticket | **(a)**: the script is in this ticket's scope, and an early number catches a slow section before the rest land |
| D5 | Seed script details | (a) Synthetic users tagged by a reserved email domain (`@dashboard-load.test`); one shared bcrypt hash so you can log in as any seeded user; `--clean` deletes exactly those users (rows cascade or are deleted by user id); refuses `NODE_ENV=production`; batched inserts with dates bound in UTC; sizes per the ticket. (b) Without `--clean` (reset the dev DB instead) | **(a)**: the dev DB is also the test DB (development.md), so the data must be removable without a reset |
| D6 | How AC4's "throwing stub" is injected | (a) `getSummary(userId, { range, at, loaders })`, with `loaders` defaulting to the real section functions; tests pass throwing ones. (b) Mock the imported modules | **(a)**: Node's test runner has no simple ESM module mocking, and the codebase already injects `at` the same way |

Small implementation details (my call, listed for the report):
- `EMPTY_SECTIONS` is an object of functions that return fresh empty shapes (`trends` takes `range` and `today`), so no caller can share or mutate one.
- ~~If `getTrends` throws, its fallback uses the profile's time zone when `profile` loaded, else UTC.~~ Superseded: the fallback always uses UTC (see Implementation notes).
- Errors are logged as `[dashboard] <section> failed: <message>`, with no user data.
- The response sends `Cache-Control: no-store`, since it's private per-user data.
- ~~The profile query is one `LEFT JOIN` selecting only the five contract columns.~~ Superseded: two primary-key lookups (see Implementation notes). A missing account gives `firstName: ''`.

## Files

| File | Change |
|---|---|
| `GG/Backend/src/Service/dashboardService.js` | Add named exports `EMPTY_SECTIONS`, `shapeProfileSummary(row)` (pure), `getProfileSummary(userId)`, `getSummary(userId, { range, at, loaders })`. Keep `handleUserDashBoard` and the default export for `web.js` |
| `GG/Backend/src/controller/homeDashboardController.js` | Add `getDashboardSummary(req, res)`: `getSummary(req.user.id, { range: req.query.range })` → 200 JSON with `Cache-Control: no-store`; 500 only if assembly itself fails |
| `GG/Backend/src/route/dashboardRoutes.js` | Add `router.get('/summary', getDashboardSummary)` |
| `GG/Backend/src/route/api.js` | (D3) Remove the v5 `GET /dashboard/:userId` route and its unused `dashboardService` import, and point the `/meta` entry at `GET /api/dashboard/summary` |
| `GG/Backend/scripts/seed-dashboard-load.cjs` | **New** (D5). Dev-only load seed + `--clean` |
| `docs/features/home-dashboard.md` | (D2) One line under "Empty shapes" about recommendations. (D3) Mention that the v5 endpoint is gone, if api.md lists it |
| `docs/api.md` | Remove the v5 dashboard route if listed (api.md:97 per PR #9); confirm the summary entry matches |

No migrations, models or frontend changes.

## Steps

1. **Profile section.** `shapeProfileSummary` + `getProfileSummary`, `EMPTY_SECTIONS`. Tests: unit (complete, no profile row, no target language, empty `profileImage` → `null`, missing account) and DB (exact key set, one user's profile only).
2. **Assembly.** `getSummary` with injectable loaders. Unit tests: every section present; a throwing section → its empty shape, the others intact, the error logged; a throwing `getRecommendations` → `[]`; recommendations get the finished sections and the same `at`; `range` normalized.
3. **Endpoint.** Route + controller (+ D3 removal). HTTP tests: 401 logged out; brand-new user → 200 with the exact key set of every section (D2); `?range=7d` → 7 points, `?range=bogus` → 30; no email/password/age or extra keys anywhere (recursive key-set check against the contract); two users A/B: A's response has A's profile and none of B's private fields; AC7 dismiss → no `play-today`; AC7 `POST /api/games/submit` → no `play-today`; (D3) `GET /api/v1/dashboard/:id` → 404.
4. **Seed script + measurement** (D4, D5). Seed a fresh Docker DB, log in as seeded users, time `GET /api/dashboard/summary` (p50/p95 over repeated requests, for a light and a heavy user), then `--clean` and check nothing tagged remains.
5. **Docs** (D2, D3) and verification.

## Tests and verification

- New test files: `test/dashboardService.test.js` (unit), `test/dashboardService.db.test.js` (DB), `test/dashboardSummary.http.test.js` (HTTP; DB cases skip without `DB_HOST`), each in the same commit as its code.
- `cd GG/Backend && npm run verify` with and without a DB (fresh MySQL 8 in Docker, sample import + `npm run migrate`), and `npm run lint` (no new findings).
- Manual end to end: both servers running, log in, `GET /api/dashboard/summary` from the browser session in each range.
- Load: the step 4 numbers go in the PR.

## Implementation notes (2026-10-26)

- **Profile query:** two primary-key lookups in parallel (`UserAccount`, `UserProfile`) rather than a raw join. The ticket allows two queries, and this avoids hand-written SQL and table-name casing.
- **`trends` fallback:** the profile section doesn't carry a time zone, so a failed `trends` falls back to zero points ending today in UTC.
- **D2 in practice:** the sample DB has active individual quests, so a new user gets `find-partner`, a `quest:<id>` card and `play-today`. The test and the contract note allow for the quest card.
- **Seed script:** `scripts/seed-dashboard-load.cjs` seeds, `--measure`s (logs in as seeded users and times the endpoint) and `--clean`s. Beyond D5 it refuses a `DB_HOST` other than localhost unless `--allow-host` is passed, because `.env` could point at a shared database without `NODE_ENV=production`. It reads `FriendsModel`'s real columns: bootstrapped DBs have no `id`/`createdAt`/`updatedAt` there, unlike `schema.mysql.sql`.
- **AC6 (partial, D4):** on a fresh MySQL 8 in Docker with 1,000 users, 50,000 completed games, 50,000 activity days, 3,000 friendships, 15,000 messages, 1,000 meetings, 300 sessions and 2,000 quest rows, 90 requests (3 users × 3 ranges, real login): **p50 11 ms, p95 17 ms, max 42 ms** against the 2 s budget. That covers the five wired sections; re-measure with `--measure` when `streak`, `social`, `milestones` and `activity` land.
- **Found, not caused by this change:** with a local `GG/Backend/.env` that sets `DB_HOST`, `auth.http.test.js` and `auth.store.test.js` fail in their setup hooks when no database is reachable (they pass with `DB_HOST` empty, and on a clean checkout).

## Risks

- **Stubbed sections change the output as they merge** (e.g. `find-partner` for everyone while `social` is stubbed). Expected, and noted in the ticket. The tests check shapes, so they don't break when real data replaces a stub.
- **AC6 can't be fully closed here** (D4); the PR gives the partial number and the ticket keeps the note.
- **Merge conflicts:** PR #6 edits the v5 route (D3). Any section PR that merges first edits `getSummary`'s loader list; both sides are one-line changes.
