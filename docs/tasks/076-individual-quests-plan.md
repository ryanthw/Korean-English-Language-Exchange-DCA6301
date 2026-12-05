# Plan: Task 076, individual quests page and progress from game submits (D6KELE-80)

Status: **agent-proposed. The ticket owner, Daniel Lim, approved the plan and D1–D9 (all as recommended, D6 = no change for now) on 2026-11-27. Implementation in progress on draft PR #71.**

Task: [076-individual-quests.md](076-individual-quests.md) · Jira: [D6KELE-80](https://dca-6301.atlassian.net/browse/D6KELE-80)

## Findings (code on `main`, 2026-11-27)

- **Three copies of the "advance quests" logic, and they disagree:**
  - `questRoutes.js` `POST /user/increment` applies `shouldReset` before incrementing.
  - `gameLogicRoutes.js` `incrementQuests` **never resets individual quests**. A daily quest completed yesterday stays completed forever there. Its team version does reset, using a third inline copy of `shouldReset`.
  - `recommendationService.questNeedsReset` is a read-only fourth copy. Its comment says to keep it in step with `questRoutes`.
- **Paying a quest twice can happen.** Every path does `findOrCreate`, then `update({ completed: true })`, then pays XP if `!wasCompleted`. Two submits at the same moment (two tabs, or a double tap; production runs several Passenger processes) can both see `completed = false` and both pay. AC2 says "exactly once".
- **`POST /api/games/submit`** (`gameRoutes.js`) does five things in order: XP, `gameStats`, a single `user.update`, `saveSoloGameSession` + `recordActivity`, then `checkAndAwardBadges`. It returns `{ errorCode, xpAwarded, totalXp, level, xpToNext, leveledUp, newBadges }`. Neither it nor the quest endpoints are documented in `api.md`.
- **Frontend:**
  - `Games.tsx` is about 2,100 lines with `view` = `menu | solo | challenge | teams`, and `?view=challenge|teams` is already read from the URL.
  - Only the **solo** flow calls `submitGameResult`. The team-quest flow calls only `/api/quests/team/increment`, and the challenge flow calls only the challenge endpoint, so neither earns solo XP or would advance individual quests.
  - `api/questsApi.ts` has only team helpers.
  - The rule 8 card (`recommendations.ts`, `questActive`) uses the server's `action.route`, which is `/games` today.
- **Seed data** (`database-import-all-in-one.sql`, also in CI) has four individual quests:

  | id | Title | Game type | Goal | XP | Resets |
  |---|---|---|---|---|---|
  | 2 | First Term Match | term-matching | 1 | 25 | never |
  | 3 | Grammar Master | grammar-quiz | 3 | 75 | never |
  | 4 | Pronunciation Practice | pronunciation-drill | 2 | 50 | never |
  | 5 | Daily Player | any game (`NULL`) | 1 | 15 | daily |

  Production presumably has the same rows. I'll verify that before deploy.
- **Existing tests will change.** Once submit advances quests, a fresh test user's first term-matching game also earns +25 (First Term Match) and +15 (Daily Player). `gamesSubmit.http.test.js` asserts `UserDailyActivity.xpEarned == GameSession.xpEarned`, so those assertions must add quest XP, the way `gameLogicSubmit.http.test.js` already does ("plus any quest XP").
- **The test-isolation rule (D6KELE-56)** forbids test quests with `gameType` NULL, and since `/submit` accepts only the three real game types, any test quest of a real type would also pay **other test files'** users. So new quest rows in tests go through the **service** with a random marker `gameType`. HTTP tests use only the seeded quests and fresh users.
- **No local database:** the agent's machine has no MySQL, Docker or WSL. DB and HTTP tests skip locally (`DB_HOST` unset) and run in CI.

## Decisions (ticket owner, 2026-11-27: all as recommended; D6 stays an open team question)

| # | Question | Options | Recommendation |
|---|---|---|---|
| D1 | Where the Quests view lives | (a) A **"Quests" card on the Games menu** that opens `view = 'quests'`, reachable as `/games?view=quests` (same pattern as `?view=teams`). (b) A section at the top of the solo view. (c) A new route `/games/quests` | **(a)**. It's discoverable, follows the existing URL pattern, and doesn't add to the solo screen |
| D2 | Rule 8 "See quest" target | (a) `action.route = '/games?view=quests&quest=<id>'`: the list opens and highlights that quest. (b) Keep `/games` | **(a)**. It's a server-side change in `recommendationService`. Card text stays the same |
| D3 | Submit response | (a) **Add** `quests: [{ questId, title, progress, goal, completed, justCompleted, xpReward }]` (the quests this game touched) and `questXpAwarded`. `xpAwarded` stays game-only (unchanged). `totalXp` / `level` / `xpToNext` / `leveledUp` now include quest XP, so the XP bar is right. (b) A separate client call after submit | **(a)**. One request, and the server decides (the ticket's reasoning). It only adds fields to the contract |
| D4 | Order and failure inside submit | Quests advance **after** the game is saved and **before** the badge check, so level badges see quest XP. A quest failure is **non-fatal** (logged; the game still counts, `quests: []`), like badges today | As described |
| D5 | `gameLogicRoutes.js` per-game `/start` + `/submit` (no frontend caller; they keep round state in an in-memory `Map`, which AGENTS.md forbids for correctness-critical state) | (a) **Keep them but switch them to the shared service** (this fixes their missing reset), and open a follow-up ticket to remove them. (b) Remove them, plus `gameLogicSubmit.http.test.js`, in this PR | **(a)**. Removing endpoints is a contract change. The follow-up gets its own review |
| D6 | **Team decision:** solo play also advances the player's team quests? (The old CRA frontend did; today only "Play this quest" in Team Battles does) | (a) No change in this ticket, recorded as `TODO(team)`. (b) Yes: submit also advances team quests through the same service | **(a)**. None of this ticket's ACs need it, and it changes Team Battle balance. I'll raise it on the ticket |
| D7 | One reset rule | Move `shouldReset` into `Service/questService.js` as `questNeedsReset(resetType, lastResetAt, now)`. `questRoutes`, `gameLogicRoutes` and `recommendationService` all import it (recommendationService re-exports it so its tests keep working). Behavior unchanged: server-local date for daily, 7 × 24 h for weekly | As described |
| D8 | Pay exactly once | (a) Claim completion **in the database**: `UPDATE UserQuestProgress SET completed = 1, completedAt = NOW() WHERE id = ? AND completed = 0`, and pay XP + activity event **only if 1 row changed**. Progress uses an atomic `progress = progress + 1`. (b) Leave it as v5 does | **(a)**. It's small and works across processes. The same claim is used by `POST /api/quests/user/increment`. I'll test it with two concurrent calls |
| D9 | Completed quests in the list | Open quests first, closest to done first (same order as rule 8). Completed permanent quests go at the bottom with a ✓, and a completed daily quest shows "Done today". Inactive quests aren't shown | As described |

## Design

### Backend
- **New `src/Service/questService.js`:**
  - `questNeedsReset(resetType, lastResetAt, now)`: pure, moved from the three copies.
  - `nextQuestState(progressRow, quest, now)`: pure. It returns `{ reset, progress, completedNow }`.
  - `advanceIndividualQuests(userId, gameType, { now })`: a DB layer that finds active individual quests for `gameType` or `NULL`, applies the reset, increments atomically, and claims completion (D8). On a claim it adds XP with level-ups (the same `xpForLevel` loop), calls `recordActivity({ xpEarned })` and `recordQuestCompleted`. It returns the touched quests plus `xpAwarded`.
  - `listUserQuests(userId, { now })`: the read used by `GET /api/quests/user/:userId`, with the same create-on-read and reset-on-read behavior.
- **`gameRoutes.js` `/submit`:** after step 5, call `advanceIndividualQuests` in a try/catch (D4), re-read the user's XP/level if quest XP was paid, then check badges. Add `quests` and `questXpAwarded` to the response (D3).
- **`questRoutes.js`:** `GET /user/:userId` and `POST /user/increment` call the service. The team routes keep their logic but import `questNeedsReset` instead of the local copy.
- **`gameLogicRoutes.js`:** `incrementQuests` calls the service (D5a). `incrementTeamQuests` imports `questNeedsReset`.
- **`recommendationService.js`:** rule 8 `action.route` becomes `/games?view=quests&quest=<id>` (D2), and `questNeedsReset` is imported and re-exported (D7).
- **No schema change:** `UserQuestProgress` already has `progress`, `completed`, `completedAt`, `lastResetAt`.

### Frontend
- **`api/questsApi.ts`:** `getUserQuests(userId)` → `UserQuest[]` on the shared `http` client, and the `quests` / `questXpAwarded` fields on `SubmitGameResultResponse` (`api/profileApi.ts`).
- **New `components/games/questDisplay.ts`** (pure): sort order (D9), percent, game-type → label key / solo game mapping, and reset label. If PR #70 (Vitest) has merged by implementation time, it gets `questDisplay.test.ts` too. Otherwise those tests go into D6KELE-111.
- **New `components/games/QuestList.tsx`:**
  - Each row: title, description, game-type badge, progress bar `progress / goal`, `+XP`, a reset label ("Daily" / "Weekly" / "One-time"), and a completed state.
  - A "Play" button starts that game type's solo round (any-game quests start term matching). The `?quest=<id>` row is highlighted and scrolled into view.
  - Loading, empty ("No quests right now") and error states use the task-056 patterns.
  - It uses `components/ui/*` (Card, Progress, Badge, Button) and theme tokens, and every string is `t('…', '…')`.
- **`Games.tsx`:** a "Quests" card on the menu (with an open-quest count), `view = 'quests'`, and `?view=quests`. After a solo game, the results screen lists the touched quests ("First Term Match 1/1 ✓ +25 XP") and shows a toast for each `justCompleted`.
- **No change** to the challenge or team-quest flows (D6).

### Docs
- `api.md`: document `POST /api/games/submit` (request and response, including the new fields), `GET /api/quests/user/:userId` (note that it writes rows on read) and `POST /api/quests/user/increment`.
- `features/home-dashboard.md` rule 8: the action route.
- `data-model.md` (Games): the completion-claim rule.

## Tests (each ships in the same commit as its code)

| File | Kind | Cases |
|---|---|---|
| `test/questService.test.js` | Unit | `questNeedsReset`: permanent, no `lastResetAt`, daily same day / next day, weekly < 7 d / ≥ 7 d. `nextQuestState`: increment, reaching the goal, already completed permanent (no change), daily reset then increment |
| `test/questService.db.test.js` | DB | Uses quests with a random marker `gameType`. It checks: the matching quest advances and a quest of another type doesn't; completion pays XP, writes `UserDailyActivity.xpEarned` and one `quest_completed` event, **once**; a second call doesn't pay a permanent quest again; a daily quest with `lastResetAt` yesterday resets and pays again; weekly the same at 7 days; **two concurrent calls pay once** (D8); an inactive quest is ignored; a level-up from quest XP is applied. Cleanup in `after` |
| `test/gamesSubmit.http.test.js` | HTTP (update) | Existing XP assertions now add the quest XP the response reports. New cases: a fresh user's first term-matching game completes "First Term Match" and "Daily Player" (`quests[].justCompleted`, `questXpAwarded` = 40, and `totalXp` includes it); a second game doesn't pay them again; a grammar-quiz game advances Grammar Master and not First Term Match; quest progress doesn't change on a 400 |
| `test/dashboardSummary.http.test.js` | HTTP (add) | Before the first game, the rule 8 card is `quest:<First Term Match id>` with route `/games?view=quests&quest=…`. After the game it's gone and the next open quest's card shows (AC2, AC3, AC4) |
| `test/questRewards.http.test.js` | HTTP (keep) | Must still pass through the refactor (`/user/increment` now uses the service) |
| `test/recommendationService.test.js` | Unit (update) | The rule 8 action route |
| `test/gameLogicSubmit.http.test.js` | HTTP (keep) | Must still pass. Its "plus any quest XP" assertion still holds |

Frontend: `npm run lint`, `npm run verify` and the manual checks below. There are no component tests (out of scope).

## Implementation notes (deviations, 2026-11-27)

- **D8 lock:** the first version serialized with a MySQL `GET_LOCK` that was released *inside* the transaction. In CI, the second concurrent request got the lock before the first had committed, didn't see its row, and its insert hit `unique_user_quest`.
  - That unique key **does** exist: migration 18 adds it. The finding above came from `database/schema.mysql.sql`, which is missing the index (existing drift, reported and not fixed here).
  - The fix is a `SELECT … FOR UPDATE` on the user's `useraccount` row, held until commit, in a READ COMMITTED transaction. The concurrency test now covers it.
- **Reset now clears `completedAt`**, as the team-vs board already did. A completed quest that didn't reset is skipped entirely, so a done-today daily quest no longer climbs past its goal. Neither change is visible through the API apart from `completedAt`.

## Implementation steps (after approval)

1. `questService.js` (pure and DB parts) plus its unit and DB tests. `questRoutes` / `gameLogicRoutes` / `recommendationService` switch to it with no behavior change except D8 and the gameLogic reset fix. `questRewards` and `gameLogicSubmit` tests stay green.
2. `/api/games/submit` advances quests (D3, D4), with the `gamesSubmit` test updates and new cases. api.md submit section.
3. Rule 8 route (D2), with the recommendation unit test and the dashboard HTTP test. home-dashboard.md.
4. Frontend: the API helpers, `questDisplay.ts`, `QuestList.tsx`, the Games menu card / `?view=quests`, and quest lines on the results screen.
5. Docs (api.md quest endpoints, data-model.md), then a follow-up ticket for D5 (remove `gameLogicRoutes`' per-game routes) and a Jira comment raising D6.

**Running the DB tests:** with no local database, I'll open the PR as a **draft after step 1** so CI runs the DB and HTTP suites on every push. I'll mark it ready when all steps are green.

## Verification

- Backend: `npm run verify` and `npm run lint` locally (DB tests skip). The full suite runs in CI with MySQL and must be green.
- Frontend: `npm run lint` and `npm run verify` (no new type errors compared with `main`).
- **Manual** (needs a DB, so someone with Docker): a new user sees the rule 8 card → "See quest" opens the Quests view with First Term Match highlighted → "Play" → finish Term Matching → the results show "First Term Match ✓ +25 XP" and "Daily Player ✓ +15 XP" → the dashboard shows the next quest's card. Do this in EN and KO at 360 px.

## Risks

- **Existing users:** quests start counting from deploy. Past games don't retroactively advance quests, and I'm not proposing a backfill. A user who played before deploy still has to play once more for "First Term Match".
- **XP inflation:** every player earns up to +15/day (Daily Player) plus the one-time quest XP. That's the designed reward, but it's new in production.
- **The refactor touches three routers.** The existing `questRewards` and `gameLogicSubmit` HTTP tests are the safety net, and they run in CI only.
- **`Games.tsx` size:** the new UI goes in separate files so the diff there stays small.

## Results (2026-11-27)

What changed (PR #71, commits on `task/076-individual-quests`):
- **Backend:**
  - New `Service/questService.js`: `questNeedsReset`, `nextQuestState`, `listUserQuests` and `advanceIndividualQuests`.
  - `questRoutes`, `gameLogicRoutes` and `recommendationService` use it (D5a, D7). The gameLogic individual-quest path now resets daily and weekly quests.
  - Pay-once: an account row lock (see the Implementation notes) plus a conditional claim (D8).
  - `POST /api/games/submit` advances quests after the game is saved and before badges, and returns `quests` and `questXpAwarded`. `totalXp` and `level` include quest XP (D3, D4).
  - Rule 8 routes to `/games?view=quests&quest=<id>` (D2).
- **Frontend:**
  - `QuestList.tsx` and `questDisplay.ts`, plus a "Quests" card on the Games menu with an open-quest count and `?view=quests&quest=` with a highlight (D1, D9).
  - The results screen lists the touched quests, with a toast for each completed one.
  - `getUserQuests` and the submit response types.
- **Docs:** `api.md` (game and quest endpoints, plus `TODO(team)` for D6), `features/home-dashboard.md` (rule 8), `data-model.md` (the unique key, the lock, and the missing index in `schema.mysql.sql`).
- **Jira:**
  - **D6KELE-112** (remove gameLogicRoutes' per-game routes, D5), linked.
  - D6 raised on D6KELE-80.
  - The `questDisplay.ts` test cases were added to D6KELE-111, since Vitest (PR #70) hadn't merged.

Verification:
- **Backend locally:** `npm run lint` passes. `npm test`: the new unit tests pass (`questService.test.js` 11, `recommendationService.test.js` updated). DB and HTTP tests skip, and the "with MySQL" failures that don't check `DB_HOST` are identical to `main` (58 = 58).
- **Backend in CI** (MySQL, run 46060075391): **887 tests, 887 pass, 0 skipped**. That includes `questService.db.test.js` (9 cases, concurrency among them), the new and updated `gamesSubmit.http.test.js` cases, the rule 8 dashboard test (AC2–AC4), and the unchanged `questRewards` and `gameLogicSubmit` tests.
  - The first CI run failed the concurrency test, which led to the lock fix.
- **Frontend:** `npm run lint` passes. `vite build` succeeds. `tsc`: 63 errors, identical to `main`. Two new errors from the `http` typing baseline were fixed with the `authApi.ts` cast pattern.
- **Not done:** the manual EN/KO 360 px run (new user → rule 8 card → Quests view → Play → results → dashboard). It needs a DB, and the agent's machine has none.

Outside this ticket (reported, not fixed):
- `database/schema.mysql.sql` is missing `unique_user_quest` and `unique_team_quest`, which migration 18 adds.
- `gameRoutes` `/submit` reads the account, computes XP, then writes it. A concurrent writer between the read and the write can lose XP. This was already true before this task, and quest XP is now applied in its own locked step.

## Review (2026-11-29)

- **D6 decided (Ryan, 2026-11-29): (a).** Solo games don't advance team quests; team quests stay a Team Battle mechanic. `api.md` records it in place of the `TODO(team)`.
- **Merged `main`.** `api.md` conflicted with task 071's accept-friend-request section; both sections kept.
- **Flaky DB test, real race (fixed):** `questService.db.test.js` failed when run in parallel with the other quest-creating test files. `listUserQuests` lists every active quest, so another file's quest deleted between the list and the `findOrCreate` failed the insert's foreign key and the whole call. The same race exists in production behind the dev-only `DELETE /api/quests/:id`. `findOrCreateProgress` now returns null on a foreign-key error and the callers skip that quest, with a DB test that fails without the fix.
- **Theme tokens:** the new Quests menu card and results block used Tailwind palette classes, which `main`'s `Games.tsx` no longer has (tasks 054/055). Switched to tokens; quests use gold.
- **`questDisplay.test.ts`** added now that Vitest is on `main` (instead of D6KELE-111).
- **Manual run done** (local DB, throwaway user, 360 px): new user → rule 8 card "First Term Match: 0 of 1" → "See quest" opens Quests with it highlighted → Play → finish Term Matching → results list "First Term Match 1/1 ✓ +25 XP" and "Daily Player 1/1 ✓ +15 XP" plus the "Quest Beginner" badge → account XP 60 (20 + 25 + 15), two `quest_completed` events → the dashboard's card moves on to "Pronunciation Practice: 0 of 2". The Quests view also checked in Korean (dev override). Quest titles and descriptions are English in both languages because they come from the `Quest` table, as badge names do.
- **Tests run:** backend `verify` 664/664 and lint; the quest DB/HTTP files together with the other quest-creating files, 109/109, twice each under `TZ=UTC` and `TZ=America/New_York`. Frontend lint, Vitest 94/94, and `tsc` with an error list identical to `main`.

