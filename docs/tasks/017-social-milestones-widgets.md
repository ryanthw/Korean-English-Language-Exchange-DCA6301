# Task 017 — Social stats and Milestones widgets (frontend)

Jira: D6KELE-46 · Epic D6KELE-4 · IP US1 AC3, AC6 · Owner: Davis Ryan

## Goal

The Home Dashboard's **Social stats** and **Milestones** widgets, built to the contract in
[features/home-dashboard.md](../features/home-dashboard.md) → "Integration contract (Sprint 1)".

## In scope

- `SocialStatsCard.tsx` `{ data?: SocialStats; loading?: boolean }`: friends, messages this week,
  calls & meetings this week, most active partner (avatar + name, links to `/chat/{id}`).
- `MilestonesCard.tsx` `{ data?: Milestones; loading?: boolean }`: recent badges (icon, name, tier,
  earned date) and the next 1–2 with `components/ui/progress` (`progress / goal`, "8 / 10"). Links
  to `/games/profile`. Badge names come from data.
- Skeletons and the contract's empty states.
- Swap the two placeholders in `HomeDashboard.tsx` for the widgets (dev fixture, like the other widgets).

## Out of scope

Backend (D6KELE-44, PR #19), badge catalog translation, confetti/animations, data wiring (D6KELE-24).

## Acceptance criteria

1. Both widgets render the fixture and the empty fixture correctly in EN/KO.
2. `mostActivePartner: null` → the rest of the card still renders, with no broken avatar.
3. FE checks: `cd GG/Frontend && npm run lint && npm run verify` pass. Checked in the browser in
   English and Korean at 360 px wide with no horizontal scroll. All strings use
   `t('English', '한국어')`. Uses `components/ui/*` and theme tokens only.
