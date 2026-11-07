# Task 027 — Store the preferred partner gender (backend/data)

| | |
|---|---|
| Source | Jira **D6KELE-26** "Add additional user signup fields to db schema - [Backend/Data]" (Epic D6KELE-7). Description written in Sprint 2 planning (D6KELE-62, 2026-11-03) |
| Specs | [features/matching.md](../features/matching.md) → Team decisions (gender preference), [data-model.md](../data-model.md) → "New column on an existing table", [security.md](../security.md) → public profile fields, [api.md](../api.md) |
| Owner / reviewers | Owner: Ryan Walker. Reviewers: TBD |
| Branch | `task/027-preferred-partner-gender` |
| Plan | [027-preferred-partner-gender-plan.md](027-preferred-partner-gender-plan.md) |
| Depends on | Nothing. **D6KELE-28** (dropdown) and **D6KELE-30** (scoring) build on it, so merge early (target was 2026-11-06) |

## Why

The team decided (2026-10-11) that gender preference is a **score factor only, never a filter**. v5 has no such field: its release notes claim one, but only the user's own `gender` is stored. This task stores `UserProfile.preferred_partner_gender`. D6KELE-30 uses it for scoring, and D6KELE-28 adds the dropdown.

## Scope

**In scope**

1. **Migration** `GG/Backend/src/migrations/NNadd-preferred-partner-gender-to-UserProfile.cjs`: take the next free number on deploy day (PR #31 uses 29–31, so probably **32**). `VARCHAR(32)`, nullable, `NULL` = no preference. A working `down`.
2. **Model** `src/models/UserProfile.js` and `database/schema.mysql.sql`.
3. **Allowed values:** the existing gender options (same list as `CreateProfile.tsx`'s `GenderOptions`), plus "no preference" stored as `NULL`. The list lives in one place on the server (`config/profile-matching.json` or `profileValidation.js`) and is returned from `GET /api/v1/profile-customization-options`, so the frontend doesn't hard-code it.
4. **Validation** in `src/Service/profileValidation.js`: an unknown value → 400 with the field error. Empty, `"No preference"` or omitted → `NULL`.
5. **Endpoints:** accept and save it in `POST /api/v1/create-profile` and `PUT /api/v1/update-profile`. Return it in the **caller's own** profile reads (what `EditProfile.tsx` / `ViewProfile.tsx` load).
6. **Privacy (recommended, confirm with the team):** private. Never in another user's view: Discover results, public profile, dashboard partner fields, AI Assistant tool output.
7. **Docs:** data-model.md (number the migration), api.md if the options response changes.

**Out of scope**

- The dropdown UI (D6KELE-28), scoring (D6KELE-30).
- Any other new signup fields: the specs define none. More fields need a new ticket and a spec change first.

## Acceptance criteria (from the ticket)

1. The migration applies on a freshly bootstrapped DB, and `down` works (undo **by name**).
2. Create/update with a valid value saves it; an invalid value → 400; omitted or "No preference" → `NULL`. Existing profiles are unaffected.
3. The caller's own profile read returns it. An HTTP test shows Discover results and another user's profile view **don't** contain it.
4. BE checks: `cd GG/Backend && npm run verify && npm run lint` pass with no new warnings. Tests ship in the same commit as the code. New migrations run on a freshly bootstrapped DB and `down` works.
