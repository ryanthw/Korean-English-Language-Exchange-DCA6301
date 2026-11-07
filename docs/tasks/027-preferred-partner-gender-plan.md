# Task 027 plan — Store the preferred partner gender (backend/data)

Status: **approved by the ticket owner (Ryan Walker), 2026-11-07: D1–D4 as recommended; D5 = option (c)** (strip the new field here, and the wider exposure goes to its own bug, **D6KELE-73**). Implemented on `task/027-preferred-partner-gender`.

Task: [027-preferred-partner-gender.md](027-preferred-partner-gender.md) · Jira D6KELE-26

## What the code does today (findings)

1. **No preference field exists.** `UserProfile` has only the user's own `gender` (`VARCHAR`, free text). Nothing validates it on the server. The frontend hard-codes `Male` / `Female` / `Other` in `CreateProfile.tsx`, `EditProfile.tsx` and `Profile.tsx`.
2. **Profile writes:** `POST /api/v1/create-profile` and `PUT /api/v1/update-profile` (plus the legacy `/CreateProfile` and `/UpdateProfile` in `web.js`) go to `userController.handleProfileCreation` / `handleProfileUpdate`. Each reads every field from `req.body` and passes them **positionally** to `userService.handleProfileCreation(…, bio, save)` / `handleProfileUpdate(…, first_name, last_name)`. `handleDataPopulation` also calls `handleProfileCreation` positionally. All routes are behind `self('body.id')`.
3. **Update keeps omitted fields.** `handleProfileUpdate` uses `keepIfEmpty`: `undefined`, `null` and `''` all mean "keep the current value". Several callers send partial bodies: `Profile.tsx` and `matchmakingProfileApi.ts` call update-profile without any new field.
4. **Options endpoint:** `GET /api/v1/profile-customization-options` returns the whole `config/profile-matching.json` (`learningGoals`, `communicationStyles`, `commitmentLevel`), read through `profileValidation.getProfileCustomizationOptions()`. D6KELE-30 will add a `weights` block to the same file.
5. **Where profile rows reach the browser.** A new column shows up automatically in every response that returns `SELECT *` or a whole Sequelize row:

   | Endpoint | Code | Who can call it | Returns the new column today? |
   |---|---|---|---|
   | `GET /api/v1/getUserProfile/:userId` | `APIController.getUserProfile` (`SELECT *`) | Any logged-in user, for any id (by design: "profile view stays open", security.md) | **Yes**: leaks for other users |
   | `GET /api/getProfile/:userId` | `userController.handleGetProfile` → `userService.getProfileById` (whole row) | Any logged-in user, any id. No frontend caller | **Yes** |
   | `GET /api/v1/user-preferences` | `APIController.getUserPreferences` (`SELECT * FROM UserProfile`, every row) | Any logged-in user. No frontend caller | **Yes**, for every user |
   | `GET /api/findMatch/:userId/…` (legacy) | `matchingService.checkFriends` returns `profiles[i].dataValues` | Self only, but the rows are other users' | **Yes** |
   | `GET /api/v1/discover-users` | `APIController.getDiscoverUsers` (explicit `up.*` column list) | Self | No |
   | AI Assistant `partnerMatching` tool | maps each match to explicit fields | Self | No |
   | Dashboard summary | `attributes: [...]` | Self | No |

   The frontend's own-profile reads (`EditProfile`, `ViewProfile`, `CreateProfile`, `Profile`, `Login`, `Games`) all use `getUserProfile` with the logged-in user's id.
6. **security.md** lists the public profile fields as an allow-list (`id, firstName, profileImage, native_language, target_language, target_language_proficiency, bio, interests, matchScore`, plus v5's `age, gender, profession, mbti, zodiac` on Discover cards). A partner preference is not in it, so "private" matches the spec.
7. **Migrations:** `main` ends at `28seed-ProfileInterests.cjs`. PR #31 (D6KELE-12) adds 29–31. The last column add on this table was `22add-bio-to-userprofile.js`.

## Decisions (ticket owner)

| # | Question | Options | Recommendation |
|---|---|---|---|
| D1 | Is the field private? | (a) **Private**: only the owner ever sees it. (b) Public like `gender`. | **(a).** security.md's public allow-list doesn't include it, and showing who someone prefers would be awkward. D6KELE-28 then shows it only on the user's own profile. |
| D2 | What does "omitted" mean on **update**? The ticket says omitted → `NULL`. | (a) **Create:** omitted → `NULL`. **Update:** omitted (`undefined`) → keep the current value; explicit `null`, `''` or `"No preference"` → `NULL`. (b) Omitted → `NULL` on update too. | **(a).** With (b), every partial update (`Profile.tsx`, `matchmakingProfileApi.ts`) would silently wipe the preference. (a) still meets AC2 ("omitted → NULL" on create; "No preference" → NULL on both; existing profiles unaffected). This differs from v5's `keepIfEmpty`, where `''` also means "keep": here `''` clears, because it's what an empty dropdown sends. |
| D3 | The options list: where and what shape? | (a) **New key** `"genderOptions": ["Male", "Female", "Other"]` in `profile-matching.json`, returned by the options endpoint. "No preference" is **not** in the list; the frontend adds it as the default and sends it (or `''`). (b) Put `"No preference"` in the list as an option. | **(a).** One list, also reusable later for validating the user's own `gender` (not done here: out of scope). Keeping "No preference" out of the list means the stored values and the list match exactly. |
| D4 | The 400 response shape for an invalid value. The ticket says "400 `VALIDATION_ERROR`". | (a) **The existing shape of these endpoints:** `400 { errorCode: 2, message, validationErrors: ['preferred_partner_gender must be one of the allowed values'] }`, the same as `learning_goal`. (b) The new-endpoint shape `{ code: 'VALIDATION_ERROR', … }` for this field only. | **(a).** The frontend already handles this shape for these two endpoints, and mixing two shapes in one endpoint is worse. |
| D5 | How far does the privacy filter go? | (a) **Strip the field** in the four leaking responses from finding 5: `getUserProfile` and `getProfile` unless the caller is the owner, `user-preferences` and legacy `findMatch` always. Leave everything else in those endpoints as is. (b) Also fix the wider problems in those endpoints (see Risks). (c) (a), plus a separate bug ticket for the wider problems. | **Decided: (c).** The new field is fully protected by (a). The existing over-exposure (every column, `Hide` ignored, `user-preferences` returns the whole table) is tracked in **D6KELE-73**, recommended to land before the D6KELE-68 deploy. |

## Implementation details (my call, listed for the report)

- **Migration file:** `32add-preferred-partner-gender-to-UserProfile.cjs` (CommonJS, `addColumn` / `removeColumn`, `VARCHAR(32)`, `allowNull: true`, `defaultValue: null`, placed after `commitment_level`/`bio` via `after` where MySQL allows). Renumber if something else merges first. If this merges before PR #31, the order on disk is 28 → 32 and later 29–31; Sequelize runs whatever is pending by name, so nothing breaks.
- **One private-fields list:** a small module `src/Service/profilePrivacy.js` exporting `PRIVATE_PROFILE_FIELDS = ['preferred_partner_gender']` and `withoutPrivateFields(row)` / `forViewer(row, viewerId)` (pure, works on raw rows and Sequelize instances via `toJSON()`). The controllers call it. D6KELE-30 can import the same list.
- **Validation:** `validatePreferredPartnerGender(value)` and `normalizePreferredPartnerGender(value, { onOmitted })` in `profileValidation.js`. Trim the value and match it exactly (case-sensitive, like `learning_goal`).
- **Service signatures:** add `preferred_partner_gender` as a **new last parameter** of `userService.handleProfileCreation` and `handleProfileUpdate`, so the positional call in `handleDataPopulation` doesn't shift. `handleDataPopulation` leaves it `undefined` (→ `NULL`).
- Both the `/api/v1/*` routes and the legacy `web.js` routes share the controllers, so both get the field.

## Steps and tests

Each step is one commit with its tests and keeps the app runnable.

1. **Schema.** Migration 32, the model attribute, `schema.mysql.sql` (`UserProfile` table), and data-model.md ("New column": migration number).
   - Verify by hand on the Docker DB: `npm run migrate` → the column exists; `npx sequelize-cli db:migrate:undo --name 32add-preferred-partner-gender-to-UserProfile.cjs --config src/config/sequelize.config.cjs` → it's gone; migrate again. Existing rows keep their data and get `NULL`.
2. **Options and validation.** `genderOptions` in `profile-matching.json` and the two helpers.
   - `test/profileValidation.test.js` (unit): each allowed value passes; an unknown value, wrong case and a non-string fail; `''`, `null` and `"No preference"` → `NULL`; `undefined` → `NULL` on create and "keep" on update.
   - Options endpoint: an HTTP case shows `data.genderOptions` equals the config list.
3. **Save on create/update.** Controllers read `req.body.preferred_partner_gender`, validate it (400 per D4) and pass it to the service.
   - `test/preferredPartnerGender.http.test.js` (DB cases skip without `DB_HOST`; creates its own users and deletes them in `after`): create with `Female` → saved; create without it → `NULL`; invalid → 400 and nothing saved; update with `"No preference"` → `NULL`; update **without** the field → unchanged (D2); a profile that never set it is unaffected by updates of other fields.
4. **Privacy filter.** `profilePrivacy.js` and the four call sites from D5.
   - `test/profilePrivacy.test.js` (unit): owner keeps the field, any other viewer doesn't; works on raw rows and Sequelize instances; other fields are untouched.
   - In the HTTP test: A sets a preference. A's own `getUserProfile` contains it. B's `getUserProfile/A`, `getProfile/A`, `user-preferences` and `discover-users` (with A visible) **don't contain the key at all**.
5. **Docs.** api.md: a line on `profile-customization-options` now returning `genderOptions`, and on create/update accepting `preferred_partner_gender` (private). matching.md: note the field exists now (Team decisions bullet). security.md: add it as an example of a private field next to the public allow-list.

Final checks: `cd GG/Backend && npm run verify && npm run lint` (no new warnings), migration up/down on a freshly bootstrapped DB (bootstrapped per `docs/development.md`, **not** by importing `schema.mysql.sql`, which targets the dev DB).

## Risks

- **Positional service arguments.** Adding a parameter in the wrong place would shift `bio`/`save`. Mitigation: new last parameter plus the HTTP tests for create/update.
- **`profile-matching.json` conflicts with D6KELE-30**, which adds `weights` to the same file. Different keys, so a trivial merge. I'll tell its owner (me) and D6KELE-28's owner the key name.
- **Pre-existing exposure, not fixed here: D6KELE-73.** `GET /api/v1/user-preferences` returns every user's whole profile row (including `Hide` profiles) to any logged-in user and has no caller; `GET /api/getProfile/:userId` likewise has no caller; `getUserProfile` returns non-public fields (e.g. `rating`, `friends_list`, `default_time_zone`) for other users and ignores `Hide`; legacy `findMatch` returns other users' full rows. Separately (not in D6KELE-73, report only): `getTrueFriendsList` returns friends' emails.
- **D6KELE-28 timing:** until it merges, nobody can set the field from the UI. D6KELE-30's gender factor is designed to be skipped when the value is `NULL`, so nothing else waits on it.

## Changes during implementation

1. **Re-running create-profile keeps the stored value when the field is omitted.** The plan said "create: omitted → NULL". `create-profile` also updates an existing profile (v5 upserts), so the same reasoning as D2 applies: omitted is `NULL` for a **new** profile and "unchanged" for an existing one. HTTP test: "re-running create-profile without the field keeps the stored value".
2. **Legacy `findMatch` is covered by a unit test with stubbed models** (`test/matchingService.test.js`), not an HTTP test. `checkFriends` crashes when fewer than six candidates exist or an `age` is missing (its top-5 slicing and `indexOf(NaN)`), so an HTTP test would depend on whatever rows the DB holds. Pre-existing; D6KELE-73 removes or replaces that endpoint.
3. **Every local DB needs `npm run migrate`.** The model now has the column, so any whole-row `UserProfile` read fails with `Unknown column 'preferred_partner_gender'` on a DB without migration 32. CI and the D6KELE-68 runbook already migrate before running.
4. Commit `729b8b8` has two transient `no-unused-vars` warnings in the new test file (helpers used by the next commit). The branch head has none.

## Results

Run 2026-11-07 on macOS, Node 22, MySQL 8 (Docker).

- **Migration** on a freshly bootstrapped scratch DB (`lm_scratch_027`: `database-import-all-in-one.sql`, then `npm run migrate` with `DATABASE_URL` pointing at it, so the dev DB was untouched): 24–28 and 32 migrated; the column is `varchar(32) NULL DEFAULT NULL` and existing rows are `NULL`. `db:migrate:undo --name 32add-preferred-partner-gender-to-UserProfile.cjs` reverted it (XP/level untouched), and `npm run migrate` re-applied it.
- **Full suite against the migrated scratch DB** (as CI runs it: `DB_HOST=127.0.0.1 DB_USER=root DB_PASSWORD= DB_NAME=lm_scratch_027 npm test`): **551 tests, 551 pass, 0 fail.**
- **New tests:** `profileValidation.test.js` (+6), `profilePrivacy.test.js` (6), `matchingService.test.js` (1), `preferredPartnerGender.http.test.js` (14: 1 without DB, 13 with DB). With the privacy changes stashed, the three leaking HTTP cases and the `findMatch` case fail, so the tests catch the leak.
- `npm run check:syntax`: 210/210 files parsed OK. `npm run lint`: no errors or warnings.
- `npm run verify` against the **unmigrated** local dev DB: 8 failures, all `Unknown column 'preferred_partner_gender'` (change 3). Passes once the DB is migrated.
- Not applicable: no frontend changes (the dropdown is D6KELE-28).
