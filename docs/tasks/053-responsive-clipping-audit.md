# Task 053: Audit and fix screen clipping and misplaced buttons on every page (D6KELE-89)

**Jira:** [D6KELE-89](https://dca-6301.atlassian.net/browse/D6KELE-89) (Task, 3 pts) · **Epic:** [D6KELE-85](https://dca-6301.atlassian.net/browse/D6KELE-85) UI Design (moved from D6KELE-6, closed as duplicate) · **Sprint:** 3 · **Owner:** unassigned

## Goal

No page scrolls sideways, cuts off content, or hides or overlaps a button, at any common screen size, in either UI language.

## Context

`docs/design/ui-spec.md` → Responsiveness: "360 px wide with no horizontal scroll" and "A known v5 issue: Discover clips at unusual resolutions."

## Step 1: Audit (do this first and attach it to the plan)

- A checklist with one row per route (`src/app/routes.tsx`, including modals and dialogs) and columns for 360, 390, 768, 1024, 1280 and 1440 px wide, plus a short-height check (e.g. 1280×650 for laptops and landscape phones). Check each in **English and Korean**. Note the width where each problem starts.
- Save it as `docs/design/responsive-audit.md` so later tickets can re-run it. Task 058 adds a dark-mode column to it.

### Suspects found in a code read (to confirm in the browser)

- **Discover:** known v5 clipping. Card stack and buttons at unusual widths and heights.
- **Schedule:** `table min-w-[600px]` (line ~1071) sits inside `overflow-x-auto`. Check the partner-availability modal, the hover tooltips (`whitespace-nowrap`) and the toolbar on small screens.
- **Games:** `grid-cols-4` boards (line ~852) and `grid-cols-3` (line ~1267) at 360 px. `whitespace-nowrap` badges. The modal overlays use `p-6` on small screens.
- **ViewProfile:** `grid-cols-4` (line ~284). **Profile:** a `whitespace-nowrap` row (line ~431).
- **Dashboard:** Learning and Social stat cards are `grid-cols-3` at 360 px with Korean labels. Check that `min-h` holds.
- **AgoraCall:** fixed `h-56` video panes. Controls on a short landscape screen.
- **AIAssistant / PostcardHub / AppShell modals:** `max-h` and scrolling on short screens, and the close button stays reachable.
- **AppShell:** sidebar/nav collapse at tablet widths. The main area clips when the on-screen keyboard is open (Chat, Tutor composer).
- **Chat / Tutor chat:** the composer stays visible on mobile (`100dvh` vs `100vh`).

## Step 2: Fix

- Fix every problem from the audit, using the layout patterns already used on the dashboard (`min-w-0`, `grid-cols-[minmax(0,1fr)]`, wrap instead of `nowrap`, `break-keep` for Korean).
- If a fix needs a design decision (e.g. a different mobile layout for Games), list it in the plan for the team rather than inventing one.
- Split into follow-up tickets if the audit finds more than one sprint of work.

**Out of scope:** color and token changes (tasks 054/055). New features.

## Acceptance criteria

1. `docs/design/responsive-audit.md` exists, and every row passes after the fixes (or links a follow-up ticket).
2. No horizontal page scroll at 360 px on any route, in English or Korean.
3. No button or control is cut off, hidden behind another element, or unreachable at any audited size.
4. `cd GG/Frontend && npm run lint && npm run verify` pass.

## Refs

`src/app/routes.tsx` · `components/AppShell.tsx` · `components/dashboard/HomeDashboard.tsx` (layout patterns)
