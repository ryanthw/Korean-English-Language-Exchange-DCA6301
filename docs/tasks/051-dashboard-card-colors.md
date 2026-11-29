# Task 051: Color the Home Dashboard cards with the accent palette (D6KELE-87)

**Jira:** [D6KELE-87](https://dca-6301.atlassian.net/browse/D6KELE-87) (Task, 2 pts) · **Epic:** [D6KELE-85](https://dca-6301.atlassian.net/browse/D6KELE-85) UI Design · **Sprint:** 3 · **Owner:** unassigned · **Depends on:** task 050 (D6KELE-86)

## Goal

Make the dashboard feel alive. Each widget gets its own accent color, so users can tell the cards apart at a glance.

## Context

Every dashboard widget renders grey `StatTile`s (`bg-muted`) with `text-muted-foreground` icons (`components/dashboard/StatTile.tsx`, `QuickLinks.tsx`). There are no accent colors anywhere in `components/dashboard/`.

## Scope

- `StatTile`: add an optional `tone` prop (one of the task 050 families). It tints the tile background (soft) and the icon (strong). With no `tone` the tile looks as it does today.
- Card headers: a colored icon badge next to each `CardTitle`.
- Mapping (from the task 050 guide):

  | Widget | Accent |
  |---|---|
  | Streak | orange |
  | Learning stats | green |
  | Social stats | blue |
  | Milestones | gold |
  | Trends chart | series use the tokens |
  | Up next | blue / info |
  | Activity feed | a colored dot per event type |
  | Quick links | each link's icon in its section's color |

- Recommendation cards: an accent per `reasonKey` group (e.g. streak/meeting = warning/orange, social = blue, games/badges = gold/green, tutor = purple).
- Milestone progress bars use the card's accent instead of `--primary`.
- Loading skeletons stay neutral.

**Out of scope:** layout changes, animation (task 052), dark-mode switching (task 057).

## Acceptance criteria

1. Every dashboard widget has its accent, and all text stays at least 4.5:1 contrast.
2. No information is shown only by color: icons and labels stay.
3. Looks right with `?fixture=1` in full, empty and "all card types" modes.
4. Colors come only from tokens (no `bg-orange-100`-style classes).
5. `cd GG/Frontend && npm run lint && npm run verify` pass. Checked in the browser in English and Korean at 360 px wide with no horizontal scroll.

## Refs

`docs/features/home-dashboard.md` · `components/dashboard/*` · `HomeDashboard.tsx` (fixture mode)
