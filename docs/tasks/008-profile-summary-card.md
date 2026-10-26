# Task 008 — Profile summary card (frontend)

| | |
|---|---|
| Source | Jira **D6KELE-16** "Create profile summary section - Frontend" (Epic D6KELE-4, Sprint 1). Team decision 2026-10-23 |
| Specs | [features/home-dashboard.md](../features/home-dashboard.md) → "Integration contract (Sprint 1)" (`ProfileSummary` type, frontend structure, widget rules, empty states), [design/ui-spec.md](../design/ui-spec.md) (components, tokens, avatars, 360 px) |
| Owner / reviewers | Owner: Davis Ryan. Reviewers: the owners of D6KELE-10 (layout), D6KELE-18 (empty-state copy) and D6KELE-19 (the backend `profile` section) |
| Branch | `task/008-profile-summary-card` |
| Plan | [008-profile-summary-card-plan.md](008-profile-summary-card-plan.md) |
| Depends on | D6KELE-10 PR #9 (merged): `dashboard/types.ts` and `dashboardFixture.ts`. D6KELE-13 PR #7 (merged): `DashboardEmptyState.tsx`. The `/home` layout (D6KELE-10 PR 2) and data wiring (D6KELE-24) **have not landed yet** (plan D6) |

## Why

The Home Dashboard shows the user's own profile at a glance: their photo, first name, native and target language with proficiency, and a link to edit the profile. When the profile is incomplete it asks them to finish it, because matching needs it (features/home-dashboard.md, "Profile summary"). The backend `profile` section is D6KELE-19. This task builds the presentational card that renders it.

## Scope

**In scope**

1. **`ProfileSummaryCard.tsx`** `{ data?: ProfileSummary; loading?: boolean }` (contract → Frontend structure).
2. **Avatar** via `UserAvatar` (`utils/profileImage.ts` for the photo URL). A missing or broken photo falls back to the generated default avatar.
3. **Greeting** "Hi, {firstName}" / "{firstName}님, 안녕하세요".
4. **Languages:** native → target language, with the proficiency in a `components/ui/badge`. Language names show in the UI language (e.g. "Korean" / "한국어"). No bilingual mapping exists in the codebase, so a small one is added (plan D2).
5. **"Edit profile" link** → `/edit-profile`.
6. **Empty state:** `profileComplete === false`, or `data` missing and not loading → the contract's Profile summary empty state ("Complete your profile to get better matches", action "Complete profile" → `/create-profile`) via `DashboardEmptyState`.
7. **Loading:** `components/ui/skeleton` placeholders at the card's final size (no layout jump).
8. Display logic (language and proficiency labels, greeting) in a plain TypeScript module so it can be tested once the frontend has a test runner (development.md → "Writing tests").

**Out of scope**

- The backend `profile` section (D6KELE-19), editing the profile inline, any field beyond the contract.
- Page layout and `/home` routing (D6KELE-10), data fetching (D6KELE-24), the empty-state copy table (D6KELE-18).
- Translating language or proficiency names on other pages (Create/Edit/View Profile).

## Acceptance criteria (from the ticket)

1. Renders the fixture profile in both UI languages. Missing photo falls back to the default avatar.
2. Incomplete profile → empty state with working link.
3. `cd GG/Frontend && npm run lint && npm run verify` pass. Checked in the browser in English and Korean at 360 px wide with no horizontal scroll. All strings use `t('English', '한국어')`. Uses `components/ui/*` and theme tokens only.
