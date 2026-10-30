# Task 008 plan — Profile summary card (frontend)

Status: **agent-proposed; D1–D6 decided by the ticket owner, Davis Ryan, 2026-10-26 (all as recommended). D5 copy is the proposed wording, open to change in review.**

Task: [008-profile-summary-card.md](008-profile-summary-card.md) · Jira D6KELE-16

## What the code does today (findings)

1. **The building blocks are on `main`.** PR #9 added `dashboard/types.ts` (with `ProfileSummary`, identical to the contract) and `dashboardFixture.ts` (`dashboardFixture.profile` = Alex, English → Korean, Intermediate, no photo, complete; `emptyDashboardFixture.profile` = incomplete, all nulls). PR #7 added `DashboardEmptyState.tsx` with the contract's props and the pattern this card follows (`LearningStatsCard.tsx`: `Card` + `CardHeader`/`CardTitle`, `loading` → skeleton, `!data` or empty → `DashboardEmptyState`, pure helpers in a `.ts` module).
2. **`/home` still renders the v5 link cards** (`routes.tsx:35` → `DashboardHome`). The layout that mounts the widgets is D6KELE-10 PR 2, not up yet. So the card can only be checked in the browser through a temporary, uncommitted mount (D6), as PR #7 did.
3. **`UserAvatar` needs a `seed`** for the generated face (`UserAvatar.tsx:8`), but `ProfileSummary` has no user id. The pages that show the user's own avatar seed it with `useAuth().userId` (`ViewProfile.tsx:156`, `CreateProfile.tsx:348`). It already falls back to the generated face when `profileImage` is null **or the image fails to load** (`onError`), and resolves server paths through `publicAssetUrl`. That covers AC1's "missing photo" case with no new code.
4. **No bilingual language or proficiency names exist.** Create/Edit Profile list `English` and `Korean` with English-only labels (`EditProfile.tsx:29-45`), and View Profile shows the raw stored value. The stored values are `English`/`Korean` and `Beginner`/`Elementary`/`Intermediate`/`Proficient`/`Fluent` (the sample DB has only `English`, `Korean`, `Beginner`). Older v5 rows may hold other spellings, so unknown values must still render.
5. **Existing copy to reuse:** "My profile / 내 프로필" (`AppShell.tsx:269`), "Edit Profile / 프로필 편집" (`ViewProfile.tsx:320`).
6. **Contract rule:** `profileComplete` is false when there is no `UserProfile` row or no `target_language`. So a complete profile always has `targetLanguage`, but `nativeLanguage` and `proficiency` can still be null.
7. **No frontend test runner** (development.md). Logic goes in a plain `.ts` module so it can be tested once Vitest is added.

## Decisions

All six were decided as recommended (Davis Ryan, 2026-10-26).

| # | Question | Options | Recommendation |
|---|---|---|---|
| D1 | Avatar seed: `ProfileSummary` has no id (finding 3) | (a) `useAuth().userId`, falling back to `firstName`: the same face as View Profile. (b) `firstName` only: a different face from the rest of the app. (c) Add `id` to `ProfileSummary` in the contract | **(a)**: no contract change, and it matches the other own-profile pages |
| D2 | Language and proficiency names in the UI language (finding 4) | (a) A small map in a new `dashboard/profileSummary.ts` for both languages and the five proficiency levels, case-insensitive; unknown values render as stored. (b) Translate languages only, and show proficiency as stored (like View Profile). (c) A shared constants file that Create/Edit/View Profile also use | **(a)**: the ticket asks for UI-language names and says to add a small map in the component when none exists. (c) would change other pages, which is out of scope |
| D3 | What an incomplete profile shows | (a) The empty state only, like the other widgets and the contract table. (b) Avatar and greeting above the empty state | **(a)**: it follows the contract and the sibling cards exactly. (b) is a UX change for the D6KELE-18 owner to propose |
| D4 | A complete profile with `nativeLanguage` or `proficiency` null (finding 6) | (a) Show what exists: the target language alone, and no badge when proficiency is null. (b) Treat it as incomplete. (c) Show "—" placeholders | **(a)**: `profileComplete` is the backend's call (D6KELE-19); the card shouldn't overrule it |
| D5 | New copy (Korean is a draft for Dr. Kim) | Card title "My profile / 내 프로필"; greeting per the ticket; languages "English → Korean" / "영어 → 한국어" with a screen-reader-only "learning" / "학습 중" instead of reading the arrow; proficiency Beginner 초급, Elementary 초중급, Intermediate 중급, Proficient 상급, Fluent 유창; link "Edit Profile / 프로필 편집"; empty state copy exactly as in the contract table | Proposed wording; change it in review if needed |
| D6 | Browser check before the `/home` layout exists (finding 2) | (a) Mount the card in `DashboardHome.tsx` locally with each fixture state, check, and revert (not committed), as PR #7 did. (b) Commit a dev-only preview route. (c) Wait for D6KELE-10 PR 2 | **(a)**: nothing extra to review or delete. The PR lists the states checked |

Small implementation details (my call, listed for the report): `lucide-react` `UserRound` for the empty-state icon and `ArrowRight` (`aria-hidden`) between the languages; the badge uses the `secondary` variant; a long first name truncates on one line rather than wrapping the layout; an empty `firstName` falls back to "Hi there" / "안녕하세요".

## Files

| File | Change |
|---|---|
| `GG/Frontend/src/app/components/dashboard/profileSummary.ts` | **New.** Pure helpers: `languageLabel(value, t)`, `proficiencyLabel(value, t)` (case-insensitive lookup; unknown → the stored value; null/blank → null), `greetingParts(firstName, t)` (the greeting split around the name, so only the name truncates: Korean puts the name first, and truncating the whole line cut off "님, 안녕하세요" in the browser check) |
| `GG/Frontend/src/app/components/dashboard/ProfileSummaryCard.tsx` | **New.** Props `{ data?: ProfileSummary; loading?: boolean }`, `ProfileSummary` imported from `./types`. `Card` titled "My profile". States: loading → skeleton of the same layout; `!data` or `!profileComplete` → `DashboardEmptyState` (`UserRound`, contract copy, → `/create-profile`); otherwise avatar (`UserAvatar`, size `lg`, seed per D1) + greeting + language row + proficiency `Badge` + "Edit Profile" `Button asChild` `Link` → `/edit-profile` |

No backend, API, schema, route or contract changes. `DashboardHome.tsx` is touched only locally for the D6 check and isn't committed. `LearningStatsCard.tsx` still declares its own `LearningStats` type; switching it to `./types` is left to D6KELE-24 (no drive-by change).

## Steps

1. `profileSummary.ts`. Check: `npm run lint`, `npm run typecheck` (no new errors).
2. `ProfileSummaryCard.tsx` with all four states. Check in the D6 harness, in English and Korean at 360 px:
   - `dashboardFixture.profile` → generated avatar, "Hi, Alex" / "Alex님, 안녕하세요", "English → Korean" / "영어 → 한국어", badge "Intermediate" / "중급", Edit Profile goes to `/edit-profile` (AC1).
   - The same with a photo path, then with a broken photo path → the photo, then the generated avatar (AC1).
   - `emptyDashboardFixture.profile` and `data` undefined → empty state; "Complete profile" goes to `/create-profile` (AC2).
   - `loading` → skeleton, with no layout jump when it switches to data.
   - Edge cases: `nativeLanguage: null`, `proficiency: null`, an unknown proficiency such as "Advanced", and a 40-character first name. No horizontal scroll.
3. Verification and report.

## Tests and verification

- No unit tests: the frontend has no test runner yet (development.md). The helpers in `profileSummary.ts` are written to be tested when one is added; the PR lists the cases above as the future test list.
- `cd GG/Frontend && npm run lint` (must pass) and `npm run verify` (build + typecheck; the 66 baseline errors, none in `dashboard/`).
- Browser: both servers running, the step 2 states in English and Korean at 360 px width with no horizontal scroll.

## Implementation notes (2026-10-26)

- **Greeting:** split around the name (`greetingParts`) so only the name truncates; truncating the whole line cut off "님, 안녕하세요" in Korean. The split layout is `aria-hidden`, and an `sr-only` copy gives screen readers the whole greeting as one phrase (flex items otherwise read as separate pieces). The full greeting is also the `title`.
- **Language row:** the screen-reader word sits before the target language in English ("English, learning Korean") and after it in Korean ("영어, 한국어 학습 중").
- **D6 as done:** the fixture states ran on a temporary public route (`/home` needs a login). Then a temporary `/home` mount fed by the existing account and profile endpoints, mapped as the contract describes for D6KELE-19, ran against the real backend and MySQL. Neither is committed. Headless Chromium (Playwright) ran 29 end-to-end checks plus a long-name check, all passing:
  - login through the form lands on `/home`; the skeleton shows, then data, at the same height (188 px)
  - an uploaded photo displays; no photo gives the same generated face as View Profile (D1)
  - EN and KO text, including what the accessibility tree reads
  - no horizontal scroll at 360, 768 and 1280 px in both languages
  - "Edit Profile" opens the Edit Profile form; for a user with no profile, the empty state's "Complete profile" opens the Create Profile form
  - no page errors or 5xx
- **Not covered:** the real summary endpoint and `/home` layout (D6KELE-19, D6KELE-10 PR 2, D6KELE-24), a real screen reader (only the accessibility tree was checked), and Dr. Kim's review of the Korean drafts.

## Risks

- **Copy and Korean wording** (D5) are drafts, which the review or Dr. Kim may change. Each is one string in `profileSummary.ts` or the card.
- **Values outside the known lists** (older v5 rows) show as stored, in English, in the Korean UI. That's visible but not broken, and it can be fixed by adding to the map.
- **Merge order with D6KELE-10 PR 2.** The layout mounts this card; whichever lands second wires it in. The props are fixed by the contract, so there's no conflict beyond the import.
