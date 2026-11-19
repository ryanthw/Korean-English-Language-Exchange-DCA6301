# Task 052: Interactive feedback (hover, press, transitions) on the dashboard and AI tutor (D6KELE-88)

**Jira:** [D6KELE-88](https://dca-6301.atlassian.net/browse/D6KELE-88) (Task, 2 pts) · **Epic:** [D6KELE-85](https://dca-6301.atlassian.net/browse/D6KELE-85) UI Design · **Sprint:** 3 · **Owner:** unassigned

## Goal

Make the dashboard and tutor react to the user, so clicks, loads and changes feel acknowledged.

## Context

`docs/design/ui-spec.md` → Animation: "`motion` (sparingly)". `motion` is already used in Discover, Games and Login. The dashboard and tutor have almost no hover, press or transition effects: `components/dashboard/*` has about 3 `hover:`/`transition` uses in total.

## Scope

Pick the final list in the plan. These are the candidates:

**Dashboard**
- Clickable cards, quick links and recommendation cards: hover lift/shadow, press scale, visible focus ring.
- Stat values count up from 0 on the first load (not on refetch).
- Milestone progress bars animate their fill.
- A dismissed recommendation card animates out (height and opacity), and the others slide into its place.
- Content fades in when the skeletons are replaced.
- Trends chart: smooth transition between 7/30/90-day ranges.
- Streak flame: a small pulse when today's activity is done.

**Tutor**
- New message bubbles fade and slide in.
- The mic button pulses or rings while listening. The speaker toggle gives press feedback.
- Scenario cards on `/tutor`: hover and press states.

**Shared:** a small helper (e.g. `useReducedMotion` from `motion`, or a `MotionCard` wrapper) so the effects are consistent.

**Rules**
- Respect `prefers-reduced-motion`: animations become instant, and nothing essential relies on them.
- Animations stay short (≤ 300 ms for UI feedback) and cause no layout shift on load.
- No new libraries.

**Out of scope:** colors (task 051), v5 pages, confetti/level-up (D6KELE-79).

## Acceptance criteria

1. Every item in the final list works with the mouse, keyboard and touch.
2. With reduce motion turned on in the OS, no element animates.
3. No visible jank at 360 px on a mid-range phone (Chrome DevTools 4× CPU throttle).
4. `cd GG/Frontend && npm run lint && npm run verify` pass. Checked in the browser in English and Korean at 360 px wide with no horizontal scroll.

## Refs

`components/dashboard/*` · `components/tutor/*` · existing `motion` usage in `Discover.tsx`, `Login.tsx`
