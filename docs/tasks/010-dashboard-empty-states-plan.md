# Task 010 plan — Dashboard empty states and error banner (frontend)

Status: **agent-proposed; D1–D4 decided by the ticket owner, Ryan Walker, 2026-10-27 (D1, D2, D4 as recommended; D3 = c). Plan approved and implemented in PR #14; the `ProfileSummaryCard` switch (D3) and the per-widget fixture checks (D4) are still open.**

Task: [010-dashboard-empty-states.md](010-dashboard-empty-states.md) · Jira D6KELE-18

## What the code does today (findings)

1. **`DashboardEmptyState.tsx` already exists on `main`** with the contracted props `{ icon, message, actionLabel, actionTo }` (task 004 plan D2). It renders a muted icon circle, the message and a small `Button asChild` → `Link`. It has no height handling: it's `py-4` content, so a card in its empty state is shorter than the same card with data.
2. **Copy is retyped inline today.** `LearningStatsCard.tsx` (main) and `ProfileSummaryCard.tsx` (open branch `task/008-profile-summary-card`) each pass their own `t('…', '…')` strings. Both match the contract table word for word, but nothing stops drift.
3. **No widget besides Learning stats is on `main`.** Profile summary (008) is on a branch; Streak, Trends, Social, Milestones, Up next, Recommendations, Activity and Quick links are still `WidgetPlaceholder` in `HomeDashboard.tsx`. So AC1's fixture sweep can only cover what has merged when this PR opens.
4. **Every action route in the table exists** in the router: `/create-profile`, `/games`, `/discover`, `/schedule`, `/partners`.
5. **No `refetch` exists yet.** `useDashboardSummary` is D6KELE-24 (task 009 is the backend side). The banner takes an `onRetry` callback, so it doesn't depend on that hook.
6. **The banner copy isn't in the contract's Empty states table.** It's only in the Jira ticket. The closest existing string is Discover's `t('Retry', '다시 시도')`.
7. **No frontend test runner** (development.md → "Writing tests"). Logic stays in plain `.ts` so it can be tested later.

## Decisions (ticket owner)

| # | Question | Options | Decision |
|---|---|---|---|
| D1 | Shape of the shared copy | **(a)** `emptyStates.ts`: `useEmptyStateCopy()` returns `Record<DashboardWidget, { message; actionLabel; actionTo }>`, all through `t()`. Widgets do `<DashboardEmptyState icon={Flame} {...copy.streak} />`. **(b)** Same, but each entry also carries a default `icon`, so widgets pass `{...copy.streak}` alone. **(c)** Change the component to `<DashboardEmptyState widget="streak" />` and look up the copy inside | **(a)**, decided 2026-10-27. Keeps the contract's props unchanged (no other ticket has to change), keeps the icon the widget owner's choice, and the spread form makes retyping copy unnecessary. (c) changes a contracted prop list |
| D2 | Error banner copy (client-visible) | **(a)** Message "We couldn't load your dashboard." / "대시보드를 불러오지 못했어요." with button "Try again" / "다시 시도". **(b)** Ticket text verbatim as the message ("…Try again" / "…다시 시도해 주세요") plus a separate "Retry" / "다시 시도" button. **(c)** Verbatim message, and the whole banner is the button | **(a)**, decided 2026-10-27. (b) says "try again" twice. (a) keeps the ticket's wording, only split between message and button. Either way I add the banner copy to the contract so it has one source |
| D3 | Migrate existing widgets onto the shared copy | **(a)** Switch `LearningStatsCard` (main, my ticket) to `useEmptyStateCopy()` in this PR; tell the 008 owner to switch `ProfileSummaryCard` (whichever PR merges second does it). **(b)** Change no widgets; each owner switches later. **(c)** Also edit the 008 branch | **(c)**, decided 2026-10-27. Switch `LearningStatsCard` here, and also switch `ProfileSummaryCard` on `task/008-profile-summary-card`. That branch can't import `emptyStates.ts` until this PR is on `main`, so: if 010 merges first, merge `main` into 008 and switch it there (coordinate with the 008 owner before pushing); if 008 merges first, switch it in this PR |
| D4 | AC1 fixture sweep when most widgets haven't merged | **(a)** Merge this PR early (ticket: "merge early"); sweep what's merged now, list the rest in the PR, and keep the Jira ticket open in "In Review" until each widget lands, then sweep and file follow-ups. **(b)** Hold the PR until all widgets merge. **(c)** Close the ticket at merge and file one "empty-state sweep" follow-up ticket | **(a)**, decided 2026-10-27. Eight tickets are waiting on this component; (b) blocks them. (c) is fine too if the team prefers closed tickets per PR |

Small implementation details (my call, listed for the report):

- **Height:** the component gets `h-full min-h-40 justify-center`: it's at least 160 px tall and centers its content in that space. `h-full` only fills the card body if the widget's `CardContent` has a height (e.g. `flex-1`), which no widget sets today. Widgets that want an exact match set a `min-h` on their `CardContent`, like `LearningStatsCard`'s tiles do. No new prop.
- **Banner:** `DashboardErrorBanner.tsx` `{ onRetry: () => void; retrying?: boolean }` built from `components/ui/alert` (`variant="destructive"`) + `components/ui/button` (`variant="outline"`, `size="sm"`), `AlertCircle` icon. Button disabled while `retrying`. It wraps at 360 px (message above the button).
- **Widget keys:** `profile`, `learning`, `streak`, `trends`, `social`, `milestones`, `upcoming`, `recommendations`, `activity` (the `DashboardSummary` section names, so `copy[section]` reads naturally).

## Files

| File | Change |
|---|---|
| `GG/Frontend/src/app/components/dashboard/emptyStates.ts` | **New.** `DashboardWidget` type, `useEmptyStateCopy()` with the nine table rows |
| `GG/Frontend/src/app/components/dashboard/DashboardEmptyState.tsx` | Refine: fill and center in the card body; update the header comment (D6KELE-18 owns it now) |
| `GG/Frontend/src/app/components/dashboard/DashboardErrorBanner.tsx` | **New.** Banner with retry (D2) |
| `GG/Frontend/src/app/components/dashboard/LearningStatsCard.tsx` | Use `copy.learning` instead of inline strings (D3) |
| `GG/Frontend/src/app/components/dashboard/ProfileSummaryCard.tsx` | Use `copy.profile` (D3 = c): on the 008 branch after this merges, or here if 008 merges first |
| `docs/features/home-dashboard.md` | Add the error banner copy under "Empty states"; note where the shared copy lives |

No backend, API, schema or route changes. `HomeDashboard.tsx` isn't touched (D6KELE-24 places the banner); for the browser check I mount the banner locally and don't commit that.

## Steps

1. `emptyStates.ts`. Check: each entry against the contract table, EN and KO, character for character. `npm run lint`, `npm run typecheck`.
2. `DashboardEmptyState.tsx` refinement and `LearningStatsCard` switch. Check: `/home` dev build, "Empty data" switch on → Learning stats empty state, "Play a game" goes to `/games`; card height doesn't jump when toggling.
3. `DashboardErrorBanner.tsx`. Check in a local, uncommitted mount in `HomeDashboard.tsx`: Retry calls the callback, disabled while `retrying`, wraps at 360 px.
4. Contract update in `home-dashboard.md`.
5. Fixture sweep (D4): every merged widget on `emptyDashboardFixture`, English and Korean, 360 px. Results and the list of not-yet-merged widgets go in the PR.
6. `npm run lint` and `npm run verify`; PR with the Korean strings listed for Dr. Kim.

## Tests and verification

- No unit tests: no frontend runner yet (development.md). Future test cases, listed in the PR: every `DashboardWidget` key has a non-empty message, label and route starting with `/`; the KO strings equal the contract table.
- `cd GG/Frontend && npm run lint` (must pass) and `npm run verify` (no new errors).
- Browser: `/home` with the empty fixture in English and Korean at 360 px, no horizontal scroll.

## Risks

- **Merge conflicts with open widget branches.** 008 (and any widget opened before this merges) imports `DashboardEmptyState` with inline copy. That still compiles: the props don't change. Switching to `useEmptyStateCopy()` is optional cleanup for each owner.
- **Copy changes after Dr. Kim's review** land in one file (`emptyStates.ts`) plus the contract table.
