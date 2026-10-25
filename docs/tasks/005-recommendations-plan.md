# Task 005 plan — Dashboard recommendations and dismissals (backend)

Task: [005-recommendations.md](005-recommendations.md) (Jira D6KELE-47). Status: **decisions made by the owner (Ryan Walker, 2026-10-25)**; plan awaiting approval to implement. No code yet.

## What the code does today (findings)

- **No `getSummary`, no `dashboardRoutes.js`.** D6KELE-19 is still To Do. `dashboardService.js` only has v5's `handleUserDashBoard`, and there is no `EMPTY_SECTIONS` stub to replace (Q3).
- **Online detection works in principle.** `connect-session-sequelize` 7.1.7 uses our `Session` model (`db[table]`), and its `touch` runs `Session.update({ expires }, { where: { sid } })`. Sequelize sets `updatedAt` on every `Model.update`, and express-session calls `touch` on each request that doesn't re-save the session (`rolling: true`, `resave: false`). A save goes through the same model, so `updatedAt` moves on both paths. Step 4 confirms this with a DB test, as the ticket asks.
- **The match lookup isn't cheap.** `matchingService.checkFriends` runs one `UserAccount` query per candidate profile (N+1) and returns `firstName + lastName`. Rule 5 therefore leaves out `params.name` (the ticket allows this; see Proposed defaults).
- **`milestones.next` has no `criteriaType`**, which rule 6's `params` needs. One `Badge.findAll({ where: { id: [...] } })` on the ≤ 2 badge ids covers it, with no contract change.
- **Quest resets are lazy.** `questRoutes.js` → `shouldReset` resets a daily/weekly `UserQuestProgress` row only when the quests page is loaded. A row can say `completed = true` for yesterday's daily quest. Rule 8 has to read past that without writing (Q2).
- `progressService` already averages pronunciation over **all** drills. Rule 7 needs the last N, so it adds its own `LIMIT` query on the existing `GameSession(userId, status)` index.
- `UserDailyActivity` today: `gamesCompleted` and `tutorSessions` give rules 9 and 4. The summary sections don't include the user's time zone, so one `UserProfile` read gives the local date.

## Decisions (owner)

All four decided by Ryan Walker on 2026-10-25: **Q1 → A, Q2 → A, Q3 → A, Q4 → A** (the recommendations below). Q1 changes no contract field, but Brock (D6KELE-48) should know that `badgeClose` and `findPartner` cards can show up as fillers. Q3 means Davis (D6KELE-19) calls `getRecommendations(userId, sections, { at })` from `getSummary`.

| # | Question | Options | Recommendation |
|---|---|---|---|
| Q1 | **"Fewer than 3 → fill from 9, then 5/6."** Rules 9/5/6 are already included whenever their conditions hold, so "fill" has to mean relaxing a condition. Re-adding rule 9 after a game conflicts with AC3 (finishing a game removes `play-today`). | **A.** Relax 6 then 5: add the closest badge from `milestones.next` at any ratio, then `find-partner` even when the user has friends. Never re-add 9. **B.** No fill: return 0–2 cards, and the frontend's empty state covers `[]`. **C.** As written, including 9 (breaks AC3). | **A.** Keeps 3 cards in most cases without contradicting AC3. Dismissed keys stay hidden in the fill too. |
| Q2 | **Rule 8: which quests count?** Daily quests nearly always exist, so "active quest not completed" fires for almost everyone. | **A.** Any active individual quest that isn't completed (applying the daily/weekly reset read-only), choosing the one with the highest `progress / goal`. **B.** Only quests the user has started (`progress > 0`). | **A.** At priority 8 it only shows when little else applies. It points new users at quests. |
| Q3 | **`getSummary` doesn't exist yet** (D6KELE-19 is To Do). | **A.** Export `getRecommendations`. Create `dashboardRoutes.js` + `homeDashboardController.js` with only the dismiss endpoint, mounted in `initAPIRoute`. D6KELE-19 calls `getRecommendations` when it builds `getSummary` (tell Davis). Test AC3 at service level: `recordActivity` a game, then `getRecommendations` drops `play-today`. **B.** Also add a minimal `getSummary` + `EMPTY_SECTIONS` here, which takes over part of D6KELE-19. | **A.** Stays in scope. Whichever of 19/47 merges second resolves the small `dashboardRoutes.js` conflict. |
| Q4 | **Rule 7 minimum drills.** "Average < 70 over the last 5 drills". What if the user has fewer than 5? | **A.** Require the full window (`weakPronunciationWindow`, 5) before firing. **B.** Average whatever exists (≥ 1 drill). | **A.** One bad first drill shouldn't count as a "weak area". The window is in config. |

### Proposed defaults (small, reversible; listed for the owner to override)

- **At most one card per rule.** Rule 1 picks the soonest meeting, rule 3 the most recently active friend, rule 6 the badge with the highest `progress / goal`, and rule 8 as in Q2. With 9 rules this gives variety across the top 5.
- **Rule 1** uses `upcoming.meetings` (already "next occurrence", soonest first). It fires when `startsAt − now ≤ meetingSoonHours`. `hours = max(1, ceil(Δ / 1 h))`, `name = partner.firstName`.
- **Rule 2:** `streak.days ≥ 2 && !streak.practicedToday` (no extra query).
- **Rule 3:** one query. Accepted friends (`FriendRequest`, both directions) joined to `Session` with `expires > now` and `updatedAt ≥ now − onlineWindowMinutes`, then `useraccount.firstName` for the chosen friend. Route `/chat/{friendId}`.
- **Rule 4:** `tutorEnabled && !anyFriendOnline && todayRow.tutorSessions === 0`.
- **Rule 5:** `social.friends === 0`. No `params.name` (findings).
- **Rule 6:** `milestones.next` entries with `progress / goal ≥ badgeCloseRatio`. `remaining = goal − progress`.
- **Rule 9:** `todayRow.gamesCompleted === 0` (no row counts as 0).
- **Dismiss validation:** length only (1–100 after trim), as the contract says. Unknown-but-valid keys are stored harmlessly. Upsert via `INSERT … ON DUPLICATE KEY UPDATE`.
- **Ranking:** sort by `priority`, ties by rule order. Drop keys with `dismissedUntil > now`, then cut to 5.

## Changes

### New files

| File | Contents |
|---|---|
| `src/migrations/26create-RecommendationDismissal.cjs` | `createTable` per data-model.md, utf8mb4; `down` drops it |
| `src/models/RecommendationDismissal.js` | Model, composite PK, `belongsTo UserAccount` |
| `src/Service/recommendationService.js` | `buildRecommendations(facts, config, now)` (pure), `loadFacts(userId, sections, { at })` (fixed queries in parallel), `getRecommendations(userId, sections, { at })`, `dismissRecommendation(userId, key, { at })`, `validateKey(key)` |
| `src/controller/homeDashboardController.js` | `dismissRecommendation(req, res)`: identity from `req.user.id`, 204/400 |
| `src/route/dashboardRoutes.js` | `POST /recommendations/:key/dismiss` (if D6KELE-19 hasn't created it first) |
| `test/recommendationService.test.js` | Unit: every rule fires / doesn't fire, ranking, the 5-card cap, dismissal filter, the fill (Q1), config thresholds, `firstName`-only params, `validateKey` |
| `test/recommendationService.db.test.js` | DB: `loadFacts` against real rows (online via `Session.updatedAt`, today's activity, the last 5 drills, quests with stale resets, another user's data never used), dismissal round trip incl. expiry, AC3 (game → no `play-today`), the session-touch check |
| `test/dashboardRecommendations.http.test.js` | HTTP: 204, 400 (empty/101 chars), 401 without a session, cross-device (two sessions, same user) |

### Edited files

| File | Change |
|---|---|
| `config/game-runtime.json` | Add the `dashboard` block (contract defaults) |
| `src/Service/gameConfig.js` | Export `DASHBOARD` (defaults when keys are missing) |
| `src/route/api.js` | `app.use('/api/dashboard', dashboardRoutes)` in `initAPIRoute` |
| `database/schema.mysql.sql` | `RecommendationDismissal` table |
| `docs/features/home-dashboard.md` | Only if a decision changes the contract (e.g. Q1 fill wording); notify Brock/Davis |

## Query budget (per dashboard load)

Run in parallel. The count stays the same however many friends, badges or quests there are:

1. `UserProfile.default_time_zone` → today's local date
2. Today's `UserDailyActivity` row
3. Online friends (`FriendRequest` ⋈ `Session` ⋈ `useraccount`, `LIMIT 1`)
4. Last N pronunciation drills (`LIMIT weakPronunciationWindow`)
5. Active individual quests ⟕ this user's `UserQuestProgress`
6. `Badge.criteriaType` for the ≤ 2 `milestones.next` ids (skipped when empty)
7. Active dismissals (`dismissedUntil > now`)

## Steps (each is one commit that keeps the app runnable and includes its tests)

1. Migration + model + schema.sql. Tests: the DB test checks the table exists and the upsert works; up/down checked by hand on a fresh DB.
2. Config block + `gameConfig.DASHBOARD`. Tests: defaults when the keys are missing.
3. Pure `buildRecommendations` + `validateKey`. Tests: the whole unit file.
4. `loadFacts` / `getRecommendations` / `dismissRecommendation`. Tests: the DB file, including the `Session.updatedAt` check. If the touch doesn't move `updatedAt`, rule 3 is turned off and reported.
5. Controller + route + mount. Tests: the HTTP file.
6. Hand-off note to D6KELE-19 (Davis) and D6KELE-48 (Brock): the call signature and anything Q1 changes.

## Verification

`npm run verify`, `npm run lint` (no new warnings), `npm run migrate` on a freshly bootstrapped Docker DB plus `migrate:undo` for 26, and the DB/HTTP tests with `DB_HOST` set. Results are reported exactly as run.

## Risks

- **`Session.updatedAt` doesn't move** (e.g. a future `disableTouch`). Rule 3 goes silent and nothing breaks. The DB test guards it.
- **Quest reset semantics** use the server's `toDateString()` (v5), not the user's time zone. Rule 8 mirrors v5 so it agrees with the quests page. Fixing that is out of scope.
- **Merge conflict with D6KELE-19** on `dashboardRoutes.js` / `api.js`. It's small; whoever merges second resolves it.
