# Task 035 — Preferred partner gender dropdown (frontend)

| | |
|---|---|
| Source | Jira **D6KELE-28** "Add additional user fields to signup screen - [Frontend]" (Epic D6KELE-7) |
| Specs | [features/matching.md](../features/matching.md) → Team decisions (gender preference), [design/ui-spec.md](../design/ui-spec.md) (bilingual UI, reuse `components/ui/*`), [api.md](../api.md) (`profile-customization-options`, create/update profile), [security.md](../security.md) → private profile fields |
| Owner / reviewers | Owner: Ryan Walker. Reviewers: TBD |
| Branch | `task/035-preferred-partner-gender-dropdown` |
| Plan | [035-preferred-partner-gender-dropdown-plan.md](035-preferred-partner-gender-dropdown-plan.md) |
| Depends on | **D6KELE-26** / task 027 (column, validation, options list, privacy filter): **merged**, so no mock is needed |

## Why

The team decided (2026-10-11) that gender preference is a **score factor only, never a filter**. Task 027 stores `UserProfile.preferred_partner_gender` and D6KELE-30 scores it, but no screen lets a user set it yet.

## Scope

**In scope**

1. `GG/Frontend/src/app/components/CreateProfile.tsx` and `EditProfile.tsx`: an optional dropdown "Preferred partner gender (optional)" / "선호하는 파트너 성별 (선택)", next to the existing Gender field.
   - Options come from `GET /api/v1/profile-customization-options` → `data.genderOptions`. **No preference** is the default and is added by the frontend.
   - Helper text: "Used to rank suggestions. Nobody is hidden from you." (EN/KO).
   - Not required; never blocks submit. Sent as `preferred_partner_gender`.
2. `src/api/profileApi.ts`: add `preferred_partner_gender` to `ProfileRow` and `genderOptions` to `ProfileOptions`.
3. `ViewProfile.tsx`: show the value. The field is private (task 027, D1), and `/view-profile` only ever shows the logged-in user's own profile.

**Out of scope**

- The column, validation, endpoints and privacy filter (D6KELE-26, done). Scoring (D6KELE-30). Discover UI (D6KELE-66).
- Any other new signup fields: none are specified.

## Acceptance criteria (from the ticket)

1. A new user can finish Create Profile with or without a preference. The saved value is shown again after a reload of Edit Profile.
2. Changing it in Edit Profile persists, and setting it back to "No preference" clears it.
3. All new text is bilingual through `t()`. The layout works at 360 px in EN and KO.
4. Existing required-field validation on both forms is unchanged.
5. FE checks: `cd GG/Frontend && npm run lint` passes and `npm run verify` adds no new type errors. Run both servers and check the flow in EN and KO at 360 px.

**Testing guidelines (ticket):** test a brand-new account (Register → Create Profile) and an existing account (Edit Profile). Check the request payload in DevTools.
