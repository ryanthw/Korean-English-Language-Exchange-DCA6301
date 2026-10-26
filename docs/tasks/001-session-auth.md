# Task 001 — Server-side sessions and authentication middleware

| | |
|---|---|
| Source | DDD Security Considerations Q3–Q4 (planned session cookie + middleware). **Not in the Iteration Plan.** It's a prerequisite for IP Feature 2 US2 AC3 (saved per-user tutor history) and per-user AI limits. The team will add it to the IP's Global Setup |
| Specs | [security.md](../security.md) (Authentication, Authorization), [api.md](../api.md) (conventions, error body), [architecture.md](../architecture.md) (Passenger/no in-memory state), DDD "Security Considerations" Q3–Q4 |
| Owner / reviewers | Owner: Davis Ryan. Reviewers: Brock Stoller, Ryan Walker, Daniel Lim |
| Branch | `task/001-session-auth` |
| Plan | [001-session-auth-plan.md](001-session-auth-plan.md) (agent-proposed; team-approved with changes 2026-10-11) |
| Delivery | **001a** (branch `task/001a-sessions`): scope items 1–5, 7–11 → acceptance 1–3, 5–11. **001b** (branch `task/001b-identity-guards`): scope item 6 → acceptance 3, 4, 9 re-checked per router. 001b implemented 2026-10-24 (D6KELE-52) |

## Why this is first

The AI Tutor, the Home Dashboard and the per-user AI rate limits all need to know **who the caller really is** (DDD: "Because the new per-user AI limits and tutor history depend on knowing who the caller is, we are adding a server-issued session cookie"). Today the server trusts a `userId` sent by the browser, so any client can act as any user, e.g. `DELETE /api/v1/delete-user/:id` or `POST /api/games/award-xp { userId, xpAmount }`. Every new feature endpoint will be built on this foundation.

## Scope

**In scope**

1. **Session issuance.** On successful login *and* registration, the server creates a session tied to the user's id and sets a signed cookie: `HttpOnly`, `SameSite=Lax`, `Secure` when `NODE_ENV=production`, signed with `SESSION_SECRET`. Regenerate the session ID on login (prevents session fixation).
2. **Persistent session store in MySQL** via a new migration (survives Passenger restarts and multiple processes). Rolling idle expiry, 7 days (team decision 2026-10-11).
3. **`GET /api/auth/me`** → 200 `{ id, user }` (no password) or 401.
4. **Logout** (`POST /api/logout`) destroys the caller's session, clears the cookie and sets *that* user's `loggedIn = false`. Remove the module-level `currUser` in `userController.js`.
5. **`requireAuth` middleware** on every `/api` route except the public allow-list: `POST /api/login`, `POST /api/v1/register`, `POST /api/logout`, `GET /api/auth/me`, `GET /api/health`, `GET /api/db-health`. Unauthenticated → **401** `{ code: "UNAUTHENTICATED", message }`. Sets `req.user = { id }`.
6. **Identity enforcement for existing endpoints.** Where a v5 endpoint takes the *acting* user's id from the path/body/query (`userId`, `senderId`, `requesterId`, `ownerId`, `challengerId`, `inviterId`, `callerId`, …), the server rejects a value that differs from `req.user.id` with **403** `{ code: "FORBIDDEN" }`. Endpoints that legitimately read *another* user's public data (profile view, game profile, badges) stay readable to any logged-in user.
7. **Explicit ownership checks** on the highest-risk endpoints: `DELETE /api/v1/delete-user/:id`, `POST /api/v1/create-profile`, `PUT /api/v1/update-profile` (both use `req.body.id`), `POST /api/games/award-xp`, chat/message endpoints (participant check via `privacyService.assertParticipant`).
8. **Remove unused, dangerous v1 endpoints.** `GET /api/v1/users` returns `SELECT * FROM useraccount`, **including every email and password hash**. `POST /api/v1/create-user` and `PUT /api/v1/update-user` are tutorial leftovers that write arbitrary accounts. The frontend uses none of them. Also, `GET /api/getUser/:userId` (used by the Games profile page) returns the full `useraccount` row **including `password`**. Exclude it.
9. **Legacy non-`/api` routes in `web.js`** (`/Register`, `/CreateProfile`, `/UpdateProfile`, `/Dashboard`, `/findFriends`, `/createFriends/:id1/:id2`, `/populateData`, `/Chat*`, `/Message*`, `/Translator`) are unused by the current frontend. **Keep them, but behind `requireAuth`** (team decision). Identity guards apply where they take a user id. *Revised in the 001b review (2026-10-26):* `/Dashboard`, `/findFriends`, `/createFriends/:id1/:id2` and `/api/addFriend` are **removed**, along with `GET /api/v1/user-names`. They exposed or changed another user's data and nothing calls them.
10. **Frontend.** `AuthContext` determines login state from `GET /api/auth/me` on load (not from sessionStorage alone). An Axios response interceptor sends any 401 to `/login`. Logout calls `POST /api/logout` before clearing local state. The frontend may keep sending its own `userId` in existing calls (they will match), so existing pages keep working without a rewrite.
11. **Tests + config.** Automated tests for the middleware and the auth endpoints. `SESSION_SECRET` added to `.env.example` (done) and documented for Plesk.

**Out of scope (follow-up tasks)**

- Removing `userId` parameters from v5 endpoints/frontend calls entirely (task 002: endpoint-by-endpoint hardening + removing `email` from Discover results).
- Ownership checks on resource-id endpoints (`/postcards/:postcardId`, `/challenges/:id`, `/teams/*` owner actions, meetings, call invites), beyond item 7. Inventory them in task 002.
- Admin role for catalog endpoints (quests, badges sync, interests).
- Login brute-force rate limiting, password reset, email verification.
- Any new feature (Tutor, Dashboard).

## Acceptance criteria

1. Logging in through the UI sets a cookie that is `HttpOnly` and `SameSite=Lax` (and `Secure` in production). The response body never contains the password hash.
2. With no cookie, `GET /api/v1/friends/1`, `DELETE /api/v1/delete-user/1` and `POST /api/games/award-xp` return **401**. `/api/health`, `/api/login` and `/api/v1/register` still work.
3. Logged in as user A, `DELETE /api/v1/delete-user/<B>` and `POST /api/games/award-xp { userId: B }` return **403**, and B's data is unchanged. The same requests for A succeed.
4. Logged in as A, `GET /api/v1/getUserProfile/<B>` still returns B's profile (read of another user's public data).
5. A and B logged in from two browsers: A clicks logout. Only A's session ends, B stays logged in, and only A's `loggedIn` flag becomes false.
6. Restarting the backend does **not** log users out (session persisted in MySQL).
7. `GET /api/v1/users`, `POST /api/v1/create-user` and `PUT /api/v1/update-user` return 404 (even when logged in), and no response from `GET /api/getUser/:id` or `GET /api/auth/me` contains a `password` field.
8. Refreshing the SPA keeps the user logged in. An expired or deleted session redirects to `/login` on the next API call.
9. All v5 pages (Discover, Partners, Chat, Schedule, Games, Postcards, Profile, AI Assistant, call) work for a logged-in user exactly as before (manual smoke checklist in the plan).
10. `npm run migrate` creates the session table on a freshly bootstrapped DB (docs/development.md), and `db:migrate:undo` removes it.
11. `GG/Backend: npm run verify` and `GG/Frontend: npm run verify` pass. New tests cover items 2, 3, 4, 5 and 7.

## Team decisions (2026-10-11)

1. **Session lifetime:** 7 days, rolling (each request extends it).
2. **Legacy `web.js` non-`/api` routes:** keep, behind `requireAuth`.
3. **Session library:** `express-session` + `connect-session-sequelize`, with a MySQL `Session` table created by our migration.
4. **Catalog/admin endpoints** (`POST/PUT/DELETE /api/quests`, `POST /api/badges/sync`, `POST /api/v1/interests`): require login, and return **403 in production** (`NODE_ENV=production`) until an admin role exists.
5. **`POST /api/v1/update-rating`, `POST /api/v1/add-comment`:** `user_id` is the person being rated (verified in `APIController.js`). The rater isn't recorded. Unused by the frontend. Require login only; redesign in a follow-up task (record the rater, one rating per partner per session).
