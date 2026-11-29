# Plan: Task 077, `GET /api/getUser/:userId` returns other users' account rows (D6KELE-77)

**Status:** agent-proposed 2026-11-28. Ticket owner (Ryan Walker) decided 2026-11-28: **A1 (a)** `lastName` is public; A2 taken as recommended (a). Plan approved 2026-11-28. Branch `task/077-getuser-account-exposure` (077 was free on origin and in open PRs on 2026-11-28).

**Ticket:** [D6KELE-77](https://dca-6301.atlassian.net/browse/D6KELE-77) (Bug, Sprint 3). Found in the PR #52 review (D6KELE-73 / task 044). **Refs:** `docs/security.md` → "Authorization rules", "Public profile fields" ("**Email is never public.**"), [task 044 plan](044-profile-endpoint-exposure-plan.md) (same fix pattern).

## Problem (verified in the code)

- `src/route/web.js:17` → `userController.handleGetUser` → `userService.getUserInfoById(userId)`: `UserAccount.findOne({ where: { id }, attributes: { exclude: ['password'] } })`.
- There's no ownership check. Any logged-in user can read any other user's `email`, `lastName`, `loggedIn`, `xp`, `level`, `gameStats`, `createdAt`/`updatedAt`. The `/api` guard (`requireAuthExceptPublic`) only requires a session.
- An unknown id answers 200 `[]`. A missing id can't reach the handler (the route needs `:userId`), so its "User not found !" branch is dead code.
- The handler has no `try/catch`, so a DB error is an unhandled rejection (D6KELE-74).

**Callers** (grep of `GG/Frontend/src`, `GG/Backend/src`, `GG/Backend/test`, `GG/socket`):

| Caller | Id passed | Fields used |
|---|---|---|
| `Profile`, `EditProfile`, `ViewProfile`, `CreateProfile` (via `api/profileApi.ts` → `fetchUserAccount`) | the session user's own id | the account row (unchanged for the owner) |
| `GamesProfile.tsx:54` (`/games/profile/:userId`) | **another user's id** | `firstName`, `lastName` (shown as the name) |
| `userController.handleAuthMe` (`getUserInfoById(sessionUserId)`) | own id, server-side | unchanged; this plan doesn't touch `getUserInfoById` |
| `test/auth.http.test.js:282` | B as A | asserts no `password` |

`fetchUserAccount` already returns `null` on any error or non-object, so a 404 for another user shows an empty name on GamesProfile rather than an error page.

## Decisions for the ticket owner (recommendation first)

| # | Question | Options | Recommendation |
|---|---|---|---|
| A1 | Is `lastName` public? GamesProfile shows `firstName lastName` for other users. security.md lists only `firstName`, but `lastName` is already sent to other users by teams (`teamRoutes.js:104, 481, 523`), challenges (`challengeRoutes.js:173, 252`) and call invites (`callInviteRoutes.js:54`) | (a) Public: allow-list `id, firstName, lastName, profileImage`, add `lastName` to security.md's public list. GamesProfile unchanged. (b) Not public: allow-list `id, firstName, profileImage` as the ticket says. GamesProfile shows the first name only for other users, and the other routes stay inconsistent with the doc (a follow-up ticket) | **(a).** It matches what the app already shows other users in four places, and keeps GamesProfile as it is. The leak the ticket is about is the email. (b) is more private but only consistent if the other four routes are changed too |
| A2 | Error body for the new 400/404 | (a) The new-endpoint convention `{ message, code }` (`VALIDATION_ERROR` / `NOT_FOUND`). (b) Keep v5 style (plain text) | **(a).** api.md: new behavior uses the standard body. The only frontend caller ignores the body (`fetchUserAccount` → `null`) |

Taken from the ticket, not re-asked: another user whose profile is `Hide` gets **404** (same as task 044, D2). NULL or blank `visibility` counts as `Show` (`isHidden`). A user with no `UserProfile` row counts as visible, as in task 044.

## Changes

1. **`src/Service/profilePrivacy.js`:** add `PUBLIC_ACCOUNT_FIELDS` (A1) and `publicAccount(row)`, an allow-list pick like `publicProfile` (plain rows and Sequelize instances; non-rows unchanged). A new `useraccount` column is private by default.
2. **`src/Service/userService.js`:** new `getUserAccountForViewer(userId, viewerId)` → `{ status: 'ok', account } | { status: 'notFound' }`:
   - load the account with `password` excluded (as today);
   - unknown id → `notFound`;
   - owner → the full row (unchanged shape for Profile/EditProfile/ViewProfile/CreateProfile);
   - another user → load `UserProfile.visibility`; `isHidden` → `notFound`; otherwise `publicAccount(row)`.
   `getUserInfoById` stays as is for `handleAuthMe`.
3. **`src/controller/userController.js` → `handleGetUser`:** `userId` must be a positive integer → otherwise 400 `{ message, code: 'VALIDATION_ERROR' }`. `notFound` → 404 `{ message: 'User not found', code: 'NOT_FOUND' }`. Viewer is `req.user.id` (the session). `try/catch` → 500 `{ message: 'Something went wrong', code: 'SERVER_ERROR' }` with no error text (the D6KELE-74 pattern; this handler is on that ticket's list, so I'll note it there). Remove the `console.log("Second Check")` in this handler since the handler is rewritten.
4. **No route change.** 401 without a session already comes from the `/api` guard.
5. **No frontend change.** If A1 = (b), `GamesProfile` still works (it shows `firstName` and an empty `lastName`); the trim already handles it.
6. **Docs:**
   - `security.md`: add a "Task 002 status, D6KELE-77 (task 077)" sentence after the D6KELE-73 one: owner gets the account row (no password); anyone else gets `PUBLIC_ACCOUNT_FIELDS` only, never email; `Hide` → 404. If A1 = (a), add `lastName` to "Public profile fields". Fix the stale line 10 note that still says `getUser` returns `password` (already marked fixed on line 13), by pointing it to this task.
   - `api.md` line 22: note the owner/other split on `/api/getUser/:userId`.

## Tests (same commit as the code)

- **New `test/userAccountExposure.http.test.js`** (real DB, same harness as `profileExposure.http.test.js`): users A, B (`Show`), C (`Hide`), D (`visibility` NULL), E (no `UserProfile` row).
  - A reads A → 200, has `email`, no `password`.
  - A reads B → 200, keys are exactly `PUBLIC_ACCOUNT_FIELDS` present on the row; no `email`, `gameStats`, `loggedIn`.
  - A reads C → 404 `NOT_FOUND`; C reads C → 200 with `email`.
  - A reads D → 200 public; A reads E → 200 public.
  - Unknown id → 404; `abc`, `0`, `-1`, `1.5` → 400 `VALIDATION_ERROR`; no session → 401.
  - A DB failure (stub `db.UserAccount.findOne` to throw) → 500 with no error text, and the next request still answers.
- **`test/profilePrivacy.test.js`:** `publicAccount` unit tests (allow-list, unknown column dropped, `email`/`password` never included, Sequelize instance, non-rows unchanged).
- **`test/auth.http.test.js:280`:** also assert B's account read has no `email`.

## Verification

- `cd GG/Backend && npm run verify && npm run lint`.
- The HTTP tests need the DB (`docker compose up -d db` + the import in `docs/development.md`), run with `TZ=UTC`. If I can't start it I'll say so.
- Browser smoke test (English and Korean, 360 px): Profile / EditProfile / ViewProfile still load the user's own name and email; `/games/profile/<other id>` shows the other user's name and no request returns their email (DevTools → Network).

## Risks

- A caller outside this repo using `getUser` for another user's email: none in `GG/socket`, and the frontend never displays another user's email.
- GamesProfile for a `Hide` user shows no name (the ticket's decision). Badges, stats, challenges and team still load from their own endpoints.

## Not in scope (noted for a follow-up ticket)

- `GET /api/challenges/friends/:userId` (`challengeRoutes.js:46, 67`) returns each **friend's email** to the user (the opponent selector). Friends only, but security.md says email is never public. Worth its own Bug.
- The other routes that return `lastName` (A1) if the team picks (b).

## Results (2026-11-28)

- Implemented as planned: `PUBLIC_ACCOUNT_FIELDS` + `publicAccount` in `profilePrivacy.js`, `userService.getUserAccountForViewer`, the rewritten `handleGetUser` (400 / 404 `{ message, code }`, generic 500 `{ message: 'Internal server error' }` like `chatController`). security.md (public fields + D6KELE-77 status) and api.md updated. Not changed: the v5 problem list at the top of security.md (line 10). It records what was inherited, and its fixes are tracked in the status lines below it.
- **New `test/userAccountExposure.http.test.js`** + updated `auth.http.test.js` and `profilePrivacy.test.js`, with the local DB (`TZ=UTC`): `userAccountExposure`, `auth`, `profileExposure`, `profilePrivacy`, `identityGuards`: **177/177**.
- **On the old handler**, 6 fail: the email-leak, Hide, 404/400 cases and the auth assertion; the DB-failure case hangs until the 300 s timeout (the unhandled rejection D6KELE-74 describes).
- `npm run verify`: 643/643 (DB tests skipped without `DB_HOST`). `npm run lint`: clean.
- Not run: the browser smoke test of GamesProfile and the own-profile pages. No frontend code changed, and the owner's response is unchanged.
