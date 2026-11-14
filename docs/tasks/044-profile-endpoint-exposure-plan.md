# Plan — Task 044: profile endpoints expose other users' full rows (D6KELE-73)

Status: **implemented 2026-11-12** after the ticket owner approved the plan with all recommendations (D1–D5 as recommended; Results at the end). Branch `task/044-profile-endpoint-exposure` (from `main` at 5d7a572; 044 was free on origin on 2026-11-12).

Ticket: D6KELE-73 (Bug, High, reporter Ryan Walker). Refs: `docs/security.md` → "Authorization rules", "Public profile fields". Recommended to land before the D6KELE-68 deploy.

## Problem (verified in the code)

| Endpoint | Code | Today | Callers (grep of `GG/Backend`, `GG/Frontend/src`, `GG/socket`) |
|---|---|---|---|
| `GET /api/v1/user-preferences` | `APIController.getUserPreferences` | `SELECT * FROM UserProfile`, every user, ignores `Hide` | none (only `preferredPartnerGender.http.test.js`) |
| `GET /api/getProfile/:userId` | `userController.handleGetProfile` → `userService.getProfileById` | full row + interests + availability, any user | none (only the same test file) |
| `GET /api/findMatch/:u/:n/:t` | `matchingController.handleMatchingFriends` → `matchingService.checkFriends` | top-5 full rows + first/last names. Already `self('params.userId')`, but it returns *other* users' rows | none (`identityGuards.http.test.js`, `matchingService.test.js`) |
| `GET /api/v1/getUserProfile/:userId` | `APIController.getUserProfile` | `SELECT *` for any id, only `preferred_partner_gender` is stripped | `fetchUserProfilePayload` (Login, Profile, CreateProfile, EditProfile, ViewProfile, Games, `matchmakingProfileApi`), always with the logged-in user's own id |

## Decisions needed (team) — my recommendation first

| # | Question | Options | Recommendation |
|---|---|---|---|
| D1 | `findMatch` | (a) delete route + `handleMatchingFriends` + `checkFriends`. (b) delegate to `findMatches` | **(a).** No caller, Discover replaced it, (b) would add an endpoint nobody uses. Ticket says to coordinate with D6KELE-30: confirm it isn't planning to reuse the route |
| D2 | Another user's `Hide` profile on `getUserProfile` | (a) 404 `{ message: 'User not found' }`. (b) 200 with public fields only | **(a).** A hidden profile is indistinguishable from a missing one, and the id space is sequential so (b) would confirm which ids exist |
| D3 | Profiles with `visibility` NULL or `''` | Treat as `Show` (what `ELIGIBLE_SQL` does) or as hidden | **Show**, to stay consistent with the Matchmaking Service |
| D4 | Public fields of `getUserProfile` for other users | Allow-list below | `id, native_language, target_language, target_language_proficiency, bio, age, gender, profession, mbti, zodiac` (security.md list + the v5 Discover fields). `interests` and `firstName`/`profileImage` come from their own endpoints. Not included: `default_time_zone, rating, learning_goal, communication_style, commitment_level, visibility, friends_list, preferred_partner_gender` |
| D5 | Admin / team-member exceptions | none | **None.** Nothing in the specs grants them; the ticket says owner or public fields |

## Changes

1. **`Service/profilePrivacy.js`**: add `PUBLIC_PROFILE_FIELDS` (D4) and `publicProfile(row)` (allow-list pick, works on raw rows and Sequelize instances). `forViewer(row, viewerId)` returns the full row for the owner and `publicProfile(row)` for anyone else, so a new private column is safe by default. Keep `withoutPrivateFields` only if something still needs it after step 3 (today only `checkFriends` and the old endpoints); otherwise remove it and `PRIVATE_PROFILE_FIELDS`.
2. **`APIController.getUserProfile`**: keep `SELECT * … WHERE id = ?`; owner → full row (including `preferred_partner_gender`, EditProfile needs it); other user → 404 if hidden (D2/D3), else `forViewer`. Response shape unchanged: `{ message: 'ok', data }`. Validate `userId` is a positive integer (400 otherwise, today a non-numeric id just 404s).
3. **Delete** `GET /api/v1/user-preferences` (route in `route/api.js`, `getUserPreferences` + its export in `APIController.js`); `GET /api/getProfile/:userId` (route in `route/web.js`, `handleGetProfile` in `userController.js`, `getProfileById` in `userService.js`); `GET /api/findMatch/…` (route, `handleMatchingFriends`, `checkFriends` and its default export in `matchingService.js`). Keep `matchingController.handleGetUser` and the named exports of `matchingService.js`. Re-run the caller grep right before deleting.
4. **Docs**: `security.md` (replace the ⚠️ paragraph, add a "task 002 status" line for D6KELE-73, list the removed routes), `api.md` (remove the three endpoints, document the owner/other split and the 404 on `Hide`), `docs/README.md` only if it lists them.
5. No migration, no model change, no frontend change (every caller already passes the session user's own id; checked `ViewProfile`, which uses `useAuth().userId`).

## Tests (same commits as the code)

- **New `test/profileExposure.http.test.js`** (pattern of `preferredPartnerGender.http.test.js`, real DB like the other `*.http.test.js`): users A, B (`Show`), C (`Hide`), D (`visibility` NULL).
  - A reads own profile → 200, includes private fields (`visibility`, `learning_goal`, `preferred_partner_gender`, …).
  - A reads B → 200, keys are exactly `PUBLIC_PROFILE_FIELDS`.
  - A reads C → 404; C reads own → 200.
  - A reads D → 200 (NULL = Show).
  - Unknown id → 404; non-numeric → 400; no session → 401.
  - The three deleted routes return 404 for a logged-in user (and 401 without a session, since the `/api` guard runs first).
- **`profilePrivacy.test.js`**: `publicProfile` / `forViewer` unit tests (allow-list, unknown column dropped, Sequelize instance, owner sees all, non-rows unchanged).
- **Update** `preferredPartnerGender.http.test.js` (remove the `getProfile` and `user-preferences` cases, keep `getUserProfile`), `auth.http.test.js:280` (still 200 for B's `Show` profile, now also assert no `visibility`), `identityGuards.http.test.js` (drop the `findMatch` case), `matchingService.test.js` (drop the `checkFriends` test).

## Verification

`cd GG/Backend && npm run verify && npm run lint`. The HTTP tests need the DB (`docker compose up -d db` + the import in `docs/development.md`); if I can't start it I'll say so rather than claim they pass. Manual check in the browser: Login, Profile, EditProfile, ViewProfile, CreateProfile and Games still load the user's own profile (English and Korean, 360 px: no UI change expected, so a smoke test only).

## Risks

- A caller outside this repo (a script, the socket server) hitting the deleted routes: grep found none in `GG/socket`; production access logs would confirm.
- `matchmakingProfileApi` reads `getUserProfile` for the session user; the owner path keeps the full row, so it is unaffected.
- D6KELE-30 may still plan to touch `checkFriends`/`findMatch` (D1).

## Not in scope (noted)

- `GET /api/getUser/:userId` (account row incl. email for other users) is not in the ticket; worth checking separately against security.md "Email is never public".
- Other task-002 items (resource ownership, removing `userId` from bodies).

## Results (2026-11-12)

- Implemented as planned. Beyond the plan: `isHidden()` helper in `profilePrivacy.js`; removed the deny-list (`PRIVATE_PROFILE_FIELDS`, `withoutPrivateFields`) since nothing used it any more; dropped now-unused imports in `web.js` and `matchingService.js`; `matchingController.handleGetUser` is kept (unrouted, untouched).
- `npm run verify`: 619/619 (DB tests skipped without `DB_HOST`). `npm run lint`: clean.
- With the local dev DB (`node --env-file=.env --test` on `profileExposure`, `preferredPartnerGender`, `identityGuards`, `auth` HTTP tests): 171/171 pass.
- Not run: the browser smoke test of the profile pages (English/Korean, 360 px); no frontend code changed.
