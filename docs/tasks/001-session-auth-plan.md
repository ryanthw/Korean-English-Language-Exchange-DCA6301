# Task 001 — Implementation Plan (agent-proposed, awaiting team review)

| | |
|---|---|
| Task | [001-session-auth.md](001-session-auth.md) |
| Proposed by | Claude Code (Opus 5.5), 2026-10-08 |
| Inputs read | Task 001; docs/security.md, api.md, architecture.md, data-model.md, development.md; DDD v2 §Security Considerations; the repository (below) |
| Status | **APPROVED WITH CHANGES (2026-10-11)**: split into 001a / 001b. See "Team review" at the bottom. **001a implemented on `task/001a-sessions` (2026-10-19), awaiting PR review.** 001b not started. |

## 1. What I found in the repository

| Finding | Evidence |
|---|---|
| Login verifies bcrypt but issues no session. It returns `id`, which the browser stores in `sessionStorage.lm_userId`. | `GG/Backend/src/controller/userController.js` `handleLogin`; `GG/Frontend/src/app/context/AuthContext.tsx` |
| `userController.js` keeps `let currUser` at module scope. Logout marks *the last user who logged in on that process* as logged out. | `userController.js` lines 4, 17, 284–298 |
| The frontend **never calls `/api/logout`**. `logout()` only clears sessionStorage. | `AuthContext.tsx`; `AppShell.tsx:366`, `EditProfile.tsx:792` |
| No auth middleware exists. Every handler trusts IDs from the path/body/query: **~110 of ~150 endpoints** reference an acting-user ID (`userId`, `senderId`, `requesterId`, `ownerId`, `challengerId`, `inviterId`, `callerId`, `id`). | Route inventory (Appendix A), generated from `src/route/*.js` + controller bodies |
| `GET /api/v1/users` returns `SELECT * FROM useraccount` (all emails + password hashes) to anyone. `POST /create-user` and `PUT /update-user` are tutorial leftovers. None are used by the frontend. | `APIController.js:75–110`; no matches in `GG/Frontend/src` |
| `GET /api/getUser/:userId` returns the full account row including `password`. It's used by `GamesProfile.tsx` to show *another* user. | `userService.getUserInfoById`; `profileApi.fetchUserAccount` |
| `POST /api/games/award-xp { userId, xpAmount }` lets any caller grant any XP to anyone. | `gameRoutes.js:59` |
| Legacy non-`/api` routes in `web.js` (incl. `GET /populateData`, which **creates accounts on a GET**) are not used by the current frontend. | `web.js`; no matches in `GG/Frontend/src` |
| All frontend calls go through the Axios `http` client with `withCredentials: true` (no raw `fetch`), so a cookie will be sent automatically. In dev, the Vite proxy makes the API same-origin. | `src/api/http.ts`, `vite.config.ts` |
| `server.js` builds the app *and* runs `sequelize.sync()`, the MCP server and `listen()` on import. That makes HTTP-level tests impossible without side effects. | `GG/Backend/src/server.js` |
| `app.set("trust proxy", 1)` is already set (needed for `Secure` cookies behind Plesk's proxy). | `server.js` |
| Pages that legitimately read **another** user's data: `GamesProfile/:userId` (user-stats, getUser, badges, challenges, my-team), `ViewProfile` (getUserProfile, interests), `Schedule` (friends' availability). | `GamesProfile.tsx`, `ViewProfile.tsx`, `Schedule.tsx` |

## 2. Design decisions I'm proposing

### 2.1 Session mechanism — `express-session` + MySQL store via Sequelize

| Option | Pros | Cons |
|---|---|---|
| **A. `express-session` + `connect-session-sequelize` (proposed)** | Real server-side sessions: logout and account deletion revoke immediately. Survives restarts and works across Passenger processes. The table is created by *our* migration (follows the schema rules). We can add a `userId` column for "log out everywhere". | 2 new deps. One DB read per request (indexed PK lookup; negligible at our scale). |
| B. `express-mysql-session` | Same as A | Creates its own table by default (bypasses migrations). Uses its own mysql2 pool. |
| C. Stateless signed cookie (`cookie-session` / HMAC token) | No table, no DB hit | Logout can't revoke a stolen cookie. Deleting an account doesn't end sessions. |

Cookie: name `lm.sid`, `httpOnly: true`, `sameSite: 'lax'`, `secure: NODE_ENV === 'production'`, `maxAge` 7 days with `rolling: true`, `saveUninitialized: false`, `resave: false`, `secret: process.env.SESSION_SECRET`. **The server refuses to start in production if `SESSION_SECRET` is missing.** Call `req.session.regenerate()` on login and register (prevents session fixation). Session data: `{ userId }` only.

CSRF: `SameSite=Lax` blocks cross-site POST/PUT/DELETE cookies. CORS already restricts credentialed origins. Removing `GET /populateData` removes the only state-changing GET I found. No CSRF token is planned for this task. **Revised in review:** browsers treat every `*.gatech.edu` site as the same site, so Lax doesn't stop a form post from another GT subdomain. `middleware/origin.js` rejects non-GET requests whose `Origin` (or `Referer`) isn't our host or an allowed CORS origin.

### 2.2 Middleware stack (order in the new `src/app.js`)

```
cors → express.json/urlencoded → session(store) → /uploads static → /api/health, /api/db-health
→ app.use('/api', requireAuth)     // skips allow-list
→ requireAuth on legacy web.js paths (/Register, /CreateProfile, /UpdateProfile, /Dashboard, /findFriends,
  /createFriends, /populateData, /Translator, /Chat*, /Message*)   // team decision #2
→ web routes, api routes (with per-route self(...) guards) → SPA fallback
```

- `requireAuth` (`src/middleware/auth.js`): if `req.session.userId` is missing → 401 `{ code: 'UNAUTHENTICATED', message }`. Otherwise `req.user = { id: Number(req.session.userId) }`. Allow-list: `POST /api/login`, `POST /api/logout`, `POST /api/v1/register`, `GET /api/auth/me`.
- `self(...locations)` (same file): a route-level guard, e.g. `self('params.userId')`, `self('body.senderId')`, `self('query.requesterId')`. For each location that is **present**, `Number(value) !== req.user.id` → 403 `{ code: 'FORBIDDEN' }`. Absent values are left to the handler (no behavior change).
- **Why per-route guards and not one global "sniff every `userId`" middleware:** some routes legitimately take *another* user's ID (Appendix A, READ-OTHER). A global rule would produce false 403s on those pages, and per-route guards make each decision visible in code review.
- **Multipart routes** (`/api/upload/*`, `/api/v1/ai-assistant/chat`, `/api/v1/upload-recording`): the guard must come **after** `multer`, because `req.body` is empty before it. A test covers this.

### 2.3 Endpoint changes

| Endpoint | Change |
|---|---|
| `POST /api/login` | On success: `regenerate` → `req.session.userId = id`. Response shape unchanged (`{ errorCode, message, id, user }`), so `Login.tsx` keeps working |
| `POST /api/v1/register` | On success: also start a session (`Register.tsx` goes straight to `/create-profile`) |
| `POST /api/logout` | `loggedIn=false` for `req.session.userId` (not `currUser`), `session.destroy`, `clearCookie('lm.sid')`. Delete `currUser`. Always 200 |
| `GET /api/auth/me` (new, in `web.js` next to login) | 200 `{ id, user }` with `password` excluded, or 401 |
| `GET /api/getUser/:userId` | `attributes: { exclude: ['password'] }` in `userService.getUserInfoById` |
| `GET /api/v1/users`, `POST /api/v1/create-user`, `PUT /api/v1/update-user` | Delete routes and the controller functions → 404 |
| Legacy `web.js` non-`/api` routes | Keep, behind `requireAuth` (team decision #2). `SELF(...)` where they take an id: `/Chats/:userId` (params.userId), `/Chat/:senderId/:receiverId` (params.senderId), `POST /Chat` and `POST /Message` (body.senderId), `/createFriends/:id1/:id2` (params.id1). Keep `GET /` (EJS home) public |
| Catalog endpoints (quests CRUD, `badges/sync`, `POST interests`) | New `devOnly` guard: 403 `{ code: 'FORBIDDEN' }` when `NODE_ENV=production` (team decision #4) |
| `DELETE /api/v1/delete-user/:id` | `self('params.id')`. Also delete that user's rows in `Session` inside the existing transaction, then destroy the current session |
| `POST /api/v1/create-profile`, `PUT /api/v1/update-profile` | `self('body.id')` |
| Chat/messages | `self(...)` on `chats/:userId`, `createChat/:senderId`, `conversation/:senderId`, `POST messages (body.senderId)`. `GET messages/:chatId` → `privacyService.assertParticipant(chatId, req.user.id)` |
| All other routes | `self(...)` per Appendix A |

### 2.4 Frontend

- `AuthContext.tsx`: add `status: 'loading' | 'authenticated' | 'anonymous'`. On mount call `GET /api/auth/me` and set `userId` from the response. Keep the `useAuth()` shape (`userId`, `setUserId`, `logout`) so the ~20 consumers don't change. Keep mirroring `userId` to sessionStorage only as a first-paint hint.
- `logout()` → `POST /api/logout` (ignore network errors) → clear state. Both existing callers automatically use it.
- `http.ts`: a response interceptor. On 401 from anything except `/api/auth/me` and `/api/login`, emit an `auth:expired` event. `AuthContext` listens, clears state, and `RequireAuthLayout` redirects to `/login`. `Login.tsx` shows a "session expired" toast if `?expired=1`.
- `RequireAuthLayout.tsx`: while `status === 'loading'`, render a spinner instead of redirecting (prevents a flash to `/login` on refresh).
- No changes to feature pages: they keep sending their own `userId`, which matches the session.

### 2.5 Testability refactor (small, mechanical)

Split `server.js` into `src/app.js` (`export function createApp({ sessionStore } = {})`: builds Express, middleware and routes; **no** sync/listen/MCP) and `src/server.js` (env checks, `createApp`, `runAfterListen`, MCP, `listen`). Production behavior is unchanged. `app.cjs` (Passenger entry) is untouched.

## 3. Files

**New**
- `GG/Backend/src/app.js`
- `GG/Backend/src/middleware/auth.js` — `requireAuth`, `self`, allow-list
- `GG/Backend/src/config/session.js` — builds the `express-session` middleware and store from env
- `GG/Backend/src/migrations/24create-Session.cjs` — `Session(sid VARCHAR(36) PK, userId INT NULL FK→useraccount ON DELETE CASCADE, expires DATETIME, data TEXT, createdAt, updatedAt)`, index on `userId` and `expires`
- `GG/Backend/src/models/Session.js`
- `GG/Backend/test/auth.middleware.test.js` — unit tests with fake req/res (no DB)
- `GG/Backend/test/auth.http.test.js` — HTTP tests via `createApp({ sessionStore: new MemoryStore() })` + `app.listen(0)` + global `fetch`. The DB-dependent cases (login against a real user, delete-user) are skipped with a clear message when `DB_HOST` is unset. CI runs them.

**Modified**
- `GG/Backend/src/server.js`, `package.json` (+`express-session`, `connect-session-sequelize`), `src/route/web.js`, `src/route/api.js` and all `src/route/*Routes.js` (add guards), `src/controller/userController.js`, `src/controller/APIController.js`, `src/Service/userService.js`, `database/schema.mysql.sql`
- `GG/Frontend/src/app/context/AuthContext.tsx`, `src/api/http.ts`, `src/api/authApi.ts` (+`meApi`, `logoutApi`), `src/app/components/RequireAuthLayout.tsx`, `src/app/components/Login.tsx` (expired toast)
- `docs/security.md` (mark the v5 vulnerability fixed), `Install_Guide.md` / `docs/development.md` (`SESSION_SECRET` on Plesk)

## 4. Steps (each leaves the app runnable)

1. Extract `src/app.js` from `server.js`. Run the app, smoke-test `/api/health` and login. (No behavior change.)
2. Migration + `Session` model + `config/session.js`. Wire the session middleware **without** `requireAuth`. Login/register set the session. Add `/api/auth/me`. Fix logout and `currUser`. Add the password exclusion.
3. Frontend: AuthContext `/me` bootstrap, logout API call, 401 interceptor, loading state. Verify the UI end-to-end while the server is still permissive.
4. Delete the dangerous/unused endpoints (`users`, `create-user`, `update-user`). Add the `devOnly` guard to catalog endpoints.
5. Turn on `requireAuth` for `/api` and the legacy `web.js` paths. Run the manual smoke checklist (§6).
6. Add `self(...)` guards router by router (api.js, games, challenges, teams, quests, badges, uploads, call-invite). Re-run the smoke checklist after each router.
7. Tests (written alongside steps 2, 5 and 6), docs, `.env.example`.

## 5. Test plan

| Test | Covers AC |
|---|---|
| `requireAuth`: no session → 401 body/shape; allow-listed paths pass; sets `req.user.id` as a number | 2 |
| `self()`: matching id passes; mismatched → 403; absent value passes; string vs number ids (`"7"` vs `7`) | 3 |
| HTTP: unauthenticated `GET /api/v1/friends/1`, `DELETE /api/v1/delete-user/1`, `POST /api/games/award-xp` → 401; `/api/health` → 200 | 2 |
| HTTP (DB): register A and B; as A, delete-user B → 403 and B still exists; award-xp for B → 403; `getUserProfile/B` → 200; `getUser/B` has no `password` | 3, 4, 7 |
| HTTP: login A on agent 1 and B on agent 2; logout A → A's `/me` 401, B's `/me` 200 | 5 |
| HTTP: `GET /api/v1/users` → 404 | 7 |
| HTTP: multipart `POST /api/upload/profile` with another user's `userId` → 403 (guard after multer) | 3 |
| Migration up/down on a bootstrapped DB (CI) | 10 |
| Restart persistence: manual (stop/start backend, refresh page, still logged in) | 6 |

## 6. Manual smoke checklist (run after steps 5 and 6)

Two accounts (A, B) that are friends. As A: login → Home → Discover (send request) → Partners → Chat with B (send, receive by polling) → Schedule (see B's availability, create/move/delete meeting) → Games (play each game; view own and B's game profile) → Challenge B → Teams (create, invite B) → Postcards (send with image) → Edit profile (upload photo, save) → AI Assistant (text) → Video call invite to B → Logout. Refresh on each page should keep you logged in. Repeat key steps in Korean UI.

## 7. Risks and mitigations

| Risk | Mitigation |
|---|---|
| A page passes another user's id to an endpoint I guard as SELF → false 403 breaks a v5 feature | Appendix A is built from frontend call sites. Step 6 goes one router at a time with the smoke checklist. 403s are logged with the route in dev. |
| Cookie not set in production (HTTPS terminated by Plesk proxy) | `trust proxy` is already 1. Verify on the Plesk staging/production URL in DevTools after deploy. If it fails, check `X-Forwarded-Proto`. |
| Missing `SESSION_SECRET` on Plesk | Fail fast at startup in production with a clear log line. Add to the deploy checklist. |
| Existing logged-in users after deploy | Everyone must log in once (no session yet). Acceptable. Tell the client. |
| Session table growth | The store's `checkExpirationInterval` cleans expired rows. |
| Legacy `GET /populateData` (kept per decision #2) still changes data on a GET. `SameSite=Lax` cookies *are* sent on top-level cross-site GET navigations, so a malicious link could make a logged-in user create a junk account | Low impact (creates an account, doesn't touch the victim's data). Recommend converting it to POST or deleting it in task 002 |
| Scope creep into task 002 (resource ownership everywhere) | Only the endpoints listed in the task get ownership logic. Others get the identity guard only. |

## 8. Questions for the team

All answered 2026-10-11 (see [task decisions](001-session-auth.md#team-decisions-2026-10-11)):

1. Session lifetime → **7-day rolling.**
2. Legacy `web.js` routes → **keep, behind `requireAuth`** (not deleted, unlike my recommendation).
3. Libraries → **approved** (option A).
4. Catalog endpoints → **403 in production** until an admin role exists.
5. Rating/comment → `user_id` is the **person rated** (checked in code; the rater isn't stored). **Login only now**, redesign later.

## Appendix A — Route classification

Legend: **PUBLIC** (no session) · **SELF(x)** (x must equal the session user) · **OTHER** (any logged-in user; reads another user's data) · **REMOVE** · **AUTH** (logged in, no identity param) · *(002)* (resource ownership check deferred to task 002).

| Router | Classification |
|---|---|
| web.js | PUBLIC: `POST /api/login`, `POST /api/logout`, `GET /api/auth/me` (new). OTHER: `GET /api/getUser/:userId` (no password), `GET /api/getProfile/:userId`. SELF(params.userId): `GET /api/findMatch/:userId/...`. AUTH: `POST /api/addFriend`. Legacy, AUTH (decision #2): `/Register`, `/Translator`, `/CreateProfile`, `/UpdateProfile`, `/Dashboard`, `/findFriends`, `/populateData`, `/Message/:chatId`. Legacy, SELF: `/Chats/:userId` (params.userId), `/Chat/:s/:r` (params.senderId), `POST /Chat` and `POST /Message` (body.senderId), `/createFriends/:id1/:id2` (params.id1) |
| api.js — account/profile | PUBLIC: `POST register`. REMOVE: `GET users`, `POST create-user`, `PUT update-user`. SELF(params.id): `DELETE delete-user/:id`. SELF(body.id): `POST create-profile`, `PUT update-profile`. SELF(query.requesterId): `GET discover-users`, `GET user-names`. OTHER: `GET getUserProfile/:userId`, `GET getUserProficiencyAndRating/:userId`. AUTH: `GET user-preferences`, `GET profile-customization-options`, `POST feedback`, `POST update-rating`, `POST add-comment` (Q5: login only, redesign later) |
| api.js — friends | SELF(params.userId): `friends/:userId`, `friends-leaderboard/:userId`, `friendRequests/:userId`. SELF(body.userId): `PUT friendRequests/:requestId/accept\|reject` *(002)*. SELF(body.requesterId): `POST addTrueFriend`, `DELETE removeTrueFriend` (verify field). SELF(body.userId / query.userId): `POST addToFriendsList`, `GET getFriendsList`. AUTH: `POST addFriend` |
| api.js — interests/availability | GET `users/:userId/interests` and `.../availability` → OTHER. POST/PUT/DELETE on both → SELF(params.userId). `GET interests` AUTH. `POST interests` **devOnly** (Q4) |
| api.js — meetings/calls | SELF(params.userId): `GET meetings/:userId`. SELF(body.user1_id): `POST createMeeting`, `DELETE deleteMeeting`, `PUT moveMeeting` *(002; verify which field is the actor)*. AUTH: `POST agora/token`, `POST zoom/create-meeting` |
| api.js — chats/messages | SELF(params.userId): `GET chats/:userId`. SELF(params.senderId): `PUT createChat/:senderId/:receiverId`, `GET conversation/:senderId/:receiverId`. SELF(body.senderId): `POST messages` + participant check. Participant check: `GET messages/:chatId`, `PUT chats/:chatId/privacy`, `POST (ai-)assistant/parse/:chatId` |
| api.js — postcards | SELF(params.userId): `received`, `sent`, `recent-media`. SELF(params.senderId): `limit/:senderId/:receiverId`. SELF(body.senderId): `POST postcards`. SELF(body.userId): `PUT :postcardId/read`, `DELETE :postcardId` *(002)* |
| api.js — AI/transcripts/other | SELF(body.userId): `ai-assistant/chat` (after multer), `save`, `load`, `clear`. SELF(params.userId): `ai-assistant/conversation/:userId`, `history/:userId`, `getTranscripts/:userId`, `dashboard/:userId`. AUTH: `translate`, `generateTranscript` *(002)*, `upload-recording` (after multer; filename uses `req.user.id`), `meta` |
| games (`/api/games`) | OTHER: `GET user-stats/:userId`. SELF(params.userId): `GET sessions/:userId`. SELF(body.userId): all `*/start`, `*/submit`, `POST submit`, `POST award-xp` |
| challenges | OTHER: `GET user/:userId`, `GET user/:userId/stats`, `GET :id`. SELF(params.userId): `GET friends/:userId`. SELF(body.challengerId): `POST /`. SELF(body.userId): `accept`, `decline`, `submit-score`, `DELETE :id` *(002)* |
| teams | OTHER: `GET my-team/:userId`, `GET search`. SELF(params.userId): `matchmake`, `current-match`, `invites/:userId`. SELF(body.userId): `create`, `join`, `leave`, invite `accept`/`decline` *(002)*. SELF(body.ownerId): `update`, `kick`, `disband`, `end-match` *(002: verify owner)*. SELF(body.inviterId): `invite`, `send-invite` |
| quests | AUTH: `GET /`, `GET team/:teamId`, `GET team-vs/...`, `POST/PUT/DELETE` catalog → **devOnly** (Q4). SELF(params.userId): `GET user/:userId`. SELF(body.userId): `POST user/increment`, `POST team/increment` |
| badges | OTHER: `GET user/:userId`, `GET user/:userId/all`. SELF(params.userId): `POST user/:userId/check`. **devOnly**: `POST sync` (Q4) |
| uploads | SELF(body.userId) **after multer**: `POST profile`, `POST team`, `POST postcard`. SELF(body.userId): `DELETE profile`, `DELETE team` |
| call-invite | SELF(body.callerId): `POST /`. SELF(params.userId): `GET incoming/:userId`. SELF(body.userId): `accept`, `decline`, `cancel` *(002)* |

Fields marked "verify" are confirmed by reading the handler during step 6, before adding the guard.

---

## Team review

*Completed 2026-10-11.*

| | |
|---|---|
| Reviewed by / date | Davis Ryan (task owner), 2026-10-11. Reviewers Brock Stoller, Ryan Walker and Daniel Lim to confirm at the next team meeting |
| Does the plan follow our DDD security design (signed cookie, middleware on every `/api` request, identity from session, 401/403)? | Yes |
| Decisions on Questions 1–5 | Recorded 2026-10-11 in §8 and in the task file |
| Changes we're making to the plan | 1. **Split the task.** **001a** = steps 1–5: the `app.js` split, session store + migration, login/register/logout/`/me`, frontend auth bootstrap + 401 handling, removing the dangerous endpoints, `devOnly` catalog guard, `requireAuth` on `/api` + legacy routes, and the explicit ownership checks in task item 7 (delete-user, create/update-profile, award-xp, chat). **001b** = step 6: per-route `self()` guards across the remaining routers (Appendix A), one router per commit with the smoke checklist. 2. Legacy `web.js` routes stay behind login instead of being deleted (decision #2). 3. Catalog endpoints are `devOnly` (decision #4). |
| Approved to implement? | ☐ Yes ☑ **Yes with changes** ☐ No |

Review points and the team's answers:

| Point raised | Team decision |
|---|---|
| Is splitting `server.js` into `app.js` (§2.5) acceptable scope for this task? | **Accept in 001a.** It's mechanical, it's required for the HTTP tests, and production behavior doesn't change. |
| Is guarding ~110 routes in one task too large? | **Yes, so we're splitting into 001a / 001b** (see Changes). That keeps each PR reviewable and gets the critical fixes (sessions, password-hash leaks, delete-user) out first. |
| Do the OTHER classifications expose more than the DDD allows (e.g. `getUserProfile` returns age/MBTI to any logged-in user)? | **Acceptable for 001.** It matches v5 Discover behavior. Which profile fields are public will be revisited in task 002. |
