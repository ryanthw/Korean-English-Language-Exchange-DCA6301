# Task 035 plan — Preferred partner gender dropdown (frontend)

Status: **approved by the ticket owner (Ryan Walker), 2026-11-09: D1 = (a), D2 = (c), D3 = (a), D4 = (a).** Implemented on `task/035-preferred-partner-gender-dropdown`.

Task: [035-preferred-partner-gender-dropdown.md](035-preferred-partner-gender-dropdown.md) · Jira D6KELE-28

## What the code does today (findings)

1. **The backend is ready (task 027, merged).** `GET /api/v1/profile-customization-options` returns `data.genderOptions = ["Male", "Female", "Other"]`. Create/update accept `preferred_partner_gender`: one of those values, or `null` / `""` / `"No preference"` → `NULL`. Omitted → `NULL` on a new profile, **unchanged** on an existing one. Anything else → `400 { errorCode: 2, message, validationErrors }`. The caller's own `getUserProfile` returns it; other users' reads strip it.
2. **`CreateProfile.tsx` doesn't call the options endpoint.** It hard-codes every list (gender, learning goals, communication styles, …). It submits with `createProfile({...})` and shows `res.message` on a non-zero `errorCode`.
3. **`EditProfile.tsx` already loads the options** (`fetchProfileOptions()` in `load()`, stored in `opts`). Its save always sends the whole body, through `createProfile` if the user has no profile yet or `updateProfile` otherwise, then reloads and goes to `/view-profile`.
4. **The Gender field** sits in a two-column grid with Profession on both forms (`grid grid-cols-2 gap-4`). Its labels are English only (`Male`/`Female`/`Other`), like the other v5 option lists.
5. **`ViewProfile.tsx` only ever shows the logged-in user's own profile** (it uses `userId` from `useAuth()`; the route `/view-profile` has no `:userId`). No other screen shows someone else's full profile, so showing the field there can't leak it.
6. **`src/api/profileApi.ts`:** `ProfileRow` and `ProfileOptions` lack the new fields. `matchmakingProfileApi.ts` reuses `ProfileOptions` but sends partial updates without the field, which the backend treats as "unchanged". No change needed there.
7. `Profile.tsx` also has a gender select, but nothing routes to or imports it (dead v5 code). Not touched; noted for the report.
8. The frontend has no unit test runner (`scripts`: `build`, `typecheck`, `verify`, `lint`). Verification is lint + verify + a manual browser check.

## Decisions (ticket owner)

| # | Question | Options | Recommendation |
|---|---|---|---|
| D1 | **Layout:** where does the dropdown go? The ticket says "next to the existing Gender field". | (a) **A full-width row directly under the Gender/Profession grid**, with the helper text below it. (b) Pair it with Gender in the grid and move Profession to its own row. | **(a).** The Korean label "선호하는 파트너 성별 (선택)" plus the helper text won't fit in a half-width column at 360 px, and (a) leaves the existing fields where they are (AC4). |
| D2 | **Option labels:** the server sends English values (`Male`/`Female`/`Other`). | (a) **Translate the labels in the new dropdown only** with a small map (`Male` → `t('Male', '남성')`, `Female` → `t('Female', '여성')`, `Other` → `t('Other', '기타')`). The value sent stays the server's string; an unknown value shows as-is. (b) Show the raw English strings, like the existing Gender dropdown. (c) (a), and also use the same map for the existing Gender dropdown on both forms and the Gender card on View Profile (display only; stored values unchanged). | **Decided: (c)**, so the two neighbouring fields don't show different languages. Other v5 lists (Profession, Zodiac, …) stay English; follow-up only. |
| D3 | **Options endpoint fails** (network error; `fetchProfileOptions()` returns `null`). | (a) **Show the dropdown with only "No preference"** (plus the user's current value in Edit Profile, see the detail below) and let the form submit. (b) Fall back to a hard-coded `["Male", "Female", "Other"]`. (c) Hide the field. | **(a).** Task 027 put the list on the server so the frontend doesn't hard-code it; the field is optional, so it should never block signup. |
| D4 | **ViewProfile:** how to show it. | (a) **An `InfoCard` "Preferred partner gender" / "선호하는 파트너 성별" in the About grid**, value or "No preference" / "선호 없음", with a small "Only you can see this" / "나만 볼 수 있음" note. (b) Same card, no note. (c) Don't show it. | **(a).** The card makes AC1/AC2 easy to check after save, and the note tells the user it isn't public, which matches the privacy decision in task 027. |

## Implementation details (my call, listed for the report)

- **What "No preference" sends:** the select's empty value `''` maps to `preferred_partner_gender: null` in the request (clearer in DevTools than `""`; the backend treats both as `NULL`). Both forms **always** send the key, so choosing "No preference" in Edit Profile clears the stored value (AC2).
- **One small shared component:** `src/app/components/PreferredPartnerGenderSelect.tsx` (select + "No preference" option + translated labels + helper text), used by both forms, so the two copies can't drift. It uses the same Tailwind classes as the neighbouring native `<select>`s (both forms use native selects, not `components/ui/select`, so this keeps the look consistent). Props: `value`, `onChange`, `options: string[]`.
- **Keep a stored value the list doesn't contain** (options failed to load, or a value later removed from the config): the component adds it as an option, so saving Edit Profile doesn't silently clear it.
- **CreateProfile** adds `fetchProfileOptions()` to its existing `Promise.all` in `load()`. Nothing else in that form moves to the server list (out of scope).
- **CreateProfile** state gets `preferredPartnerGender: ''`; `EditProfile` gets `useState('')`, set from `profile.preferred_partner_gender ?? ''` in `load()`.
- **Types:** `ProfileRow.preferred_partner_gender?: string | null`; `ProfileOptions.genderOptions?: string[]` (optional, so a stale backend without the key still typechecks and falls back to D3).

## Steps and checks

Each step is one commit and keeps the app building.

1. **Types and component.** `profileApi.ts` types; `PreferredPartnerGenderSelect.tsx`.
   - `npm run lint`, `npm run verify`.
2. **Create Profile.** Load options, add the field (D1 placement), send it.
   - Manual: new account → Create Profile with no preference → payload has `"preferred_partner_gender": null`; again with `Female` → payload has `"Female"`. Required-field errors still fire as before when Name/Age/Gender/… are empty (AC4).
3. **Edit Profile.** Load the stored value, add the field, send it on both the create and update paths.
   - Manual: set `Male` → save → reload Edit Profile → shows `Male` (AC1). Change to "No preference" → save → reload → "No preference", and `getUserProfile` returns `null` (AC2).
4. **View Profile.** The `InfoCard` from D4.
5. **Docs.** matching.md: the Team decisions bullet says the dropdown exists (D6KELE-28 done). This plan's Results section.

**Final checks:** `cd GG/Frontend && npm run lint` (must pass) and `npm run verify` (no new type errors, compared with `main`). Both servers running (per `docs/development.md`), against a DB with migration 32 applied: the flows above in **EN and KO at 360 px** (Chrome DevTools device mode), checking the request payloads in the Network tab. Also check that another user's `getUserProfile/<id>` response still has no `preferred_partner_gender` key (it shouldn't; the backend strips it).

No backend changes, so no backend tests or migrations.

## Risks

- **Local DB without migration 32:** any whole-row `UserProfile` read fails with `Unknown column` (see task 027, "Changes during implementation" 3). Run `npm run migrate` in `GG/Backend` before the manual check.
- **Merge conflicts** with other open branches that edit `CreateProfile.tsx` / `EditProfile.tsx`. None of the open `task/*` branches touch them today (checked on 2026-11-09); the change is additive.
- **Task number:** 035 was chosen because 028–034 are taken on remote branches (032 has no doc, but may be reserved by someone; renumber if so).

## Changes during implementation

1. **D2 (c) needed a shared label helper:** `src/app/constants/genderLabels.ts` (`genderLabel(value, t)`), used by the new component, the Gender dropdown on both forms, and the Gender card on View Profile.
2. **View Profile's `InfoCard` got an optional `note` prop** (a lock icon and a small line) for "Only you can see this". The preferred-gender card sits full width under the About grid and only renders once a profile row has loaded.
3. Steps 1–4 landed as one commit per file group: types/helpers/component, Create Profile, Edit Profile, View Profile.

## Results

Run 2026-11-09 on macOS, Node 24, MySQL 8 (Docker dev DB, migrations through 33 applied), Chrome.

- **`npm run lint`:** passes, no warnings.
- **`npm run verify`:** the build passes. `tsc --noEmit` reports the same **63** errors as `main` before the change (identical list, all pre-existing `http`-typing errors in `src/api/*` and a few components; see development.md). No new type errors.
- **Manual flow** with two throwaway accounts registered for the test. Request bodies were read by hooking the page's `XMLHttpRequest.send`.
  - **Create Profile, no preference (EN):** submitting with required fields empty shows the same six field errors as before and none for the new field (AC4). After filling them in, `POST /api/v1/create-profile` sends `"preferred_partner_gender": null` and the app goes on to `/discover`.
  - **Create Profile, `Female` (EN, 360 px):** sends `"Female"`, which is stored. Edit Profile shows `Female` after a reload (AC1).
  - **Edit Profile (KO, 360 px):** both gender dropdowns show 남성/여성/기타 and the new one defaults to 선호 없음. Setting 여성 and saving sends `PUT … "preferred_partner_gender": "Female"`, which is stored. After a reload the form shows it. Setting 선호 없음 and saving sends `null`, which stores `NULL`, and the form shows 선호 없음 after a reload (AC1, AC2).
  - **View Profile (KO, 360 px):** shows 성별 남성 and the card 선호하는 파트너 성별 / 여성 / 🔒 나만 볼 수 있음.
  - **Privacy:** a second account's `GET /api/v1/getUserProfile/<first account>` has no `preferred_partner_gender` key (it still has `gender`).
  - **D3 fallback:** with `profile-customization-options` forced to fail, Edit Profile's dropdown shows `No preference` plus the stored `Female`, which stays selected.
  - **360 px:** Chrome won't make the window narrower than 500 px, so I loaded the pages in a 360 px same-origin iframe. `scrollWidth` matches the viewport (no horizontal scroll) on Create, Edit and View Profile in both languages. The helper text wraps to two lines in EN and fits on one line in KO.
- **Not run:** backend tests (no backend change).
- **Left behind:** one throwaway account (`t035a.*@example.test`) stays in my local dev DB. The second one was deleted through `DELETE /api/v1/delete-user`.
- **Report only (not fixed):** `Profile.tsx` is dead v5 code with its own gender select. Profession/Zodiac/MBTI/proficiency labels are still English in KO mode.
