# Task 058: Dark mode QA pass on every page and fix what breaks (D6KELE-94)

**Jira:** [D6KELE-94](https://dca-6301.atlassian.net/browse/D6KELE-94) (Task, 2 pts) · **Epic:** [D6KELE-85](https://dca-6301.atlassian.net/browse/D6KELE-85) UI Design · **Sprint:** 3 · **Owner:** unassigned · **Depends on:** task 057 (switcher), tasks 054/055 (tokens) · Reuses the route list from task 053's `docs/design/responsive-audit.md`

## Goal

Every page is readable and looks intentional in dark mode.

## Scope

- Go through every route, dialog and toast in dark mode at 360 px and desktop, in English and Korean. Record the results as a "Dark mode" column in `docs/design/responsive-audit.md`.
- Known risk areas to check:
  - Images and artwork on dark backgrounds: postcards and stamps, profile placeholders, game assets, logos. Add a light backing or border where needed.
  - Recharts colors (Trends chart) and the Schedule grid cell states.
  - Tutor correction highlights: still readable, and still marked by icon/label, not color alone.
  - Agora video tiles, the incoming-call notifier, and AIAssistant/Translator modals.
  - Inputs, placeholders, disabled states, focus rings (`--ring`), scrollbars.
  - Leftover hard-coded colors that tasks 054/055 missed.
- Fix what breaks, using tokens only. Anything big gets its own follow-up ticket.
- Run a contrast checker (Lighthouse or axe DevTools) on the dashboard, tutor chat, Discover and Schedule in dark mode.

## Acceptance criteria

1. Every route has a "Dark mode: pass" row in the audit doc, or a linked follow-up ticket.
2. No text below 4.5:1 contrast on the four checked pages (attach the Lighthouse/axe results to the PR).
3. Switching themes back and forth on every page leaves no stale colors.
4. `cd GG/Frontend && npm run lint && npm run verify` pass.

## Refs

Task 053 audit doc · task 057
