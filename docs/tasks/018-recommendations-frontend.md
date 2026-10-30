# Task 018 — Recommendation cards (frontend)

Jira: D6KELE-48 · Epic D6KELE-5 · IP US2 AC1, AC4, AC6 · Owner: Brock Stoller

## Goal

The "For you" recommendation cards at the top of the Home Dashboard, built to the contract in
[features/home-dashboard.md](../features/home-dashboard.md) → "Integration contract (Sprint 1)" and
"Recommendation keys and params". The backend that produces the cards is done (task 005, PR #8).

## In scope

- `RecommendationsSection.tsx` `{ data?: Recommendation[]; loading?: boolean; onDismiss: (key: string) => Promise<void> }`.
  "For you" / "추천" heading. Render 0–5 cards **in the order received** (no re-sort, no filter).
  Stack or scroll at 360 px with no page-level horizontal scroll.
- A `reasonKey → { text(params), buttonLabel }` map with EN and KO for all 9 reasons. An unknown
  `reasonKey` skips the card (forward compatible).
- One-tap action → `navigate(action.route)`. ✕ button with `aria-label` → `onDismiss(key)` with the raw key
  (e.g. `say-hi:31`). Dismiss removes the card immediately.
- Skeleton and the contract empty state (`[]`).
- Fixture: at least one card of each `reasonKey`, shaped like the card reference (add them if missing).
- Swap the placeholder in `HomeDashboard.tsx`.

## Out of scope

Rule logic (task 005), the dismiss API call and `encodeURIComponent` (D6KELE-24 `dashboardApi.dismissRecommendation`),
data wiring (D6KELE-24).

## Acceptance criteria

1. All 9 reasons render in EN and KO with params filled in. Korean copy is listed in the PR for Dr. Kim.
2. Dismiss removes the card immediately. Action buttons open the right route.
3. 1 or 2 cards render without layout gaps. `findPartner` with no name and `badgeClose` with an unknown or
   empty `criteriaType` read naturally in both languages. `meetingSoon` with `hours: 1` reads naturally.
4. FE checks: `cd GG/Frontend && npm run lint && npm run verify` pass. Checked in the browser in English and
   Korean at 360 px wide with no horizontal scroll. All strings use `t('English', '한국어')`. Uses
   `components/ui/*` and theme tokens only.
