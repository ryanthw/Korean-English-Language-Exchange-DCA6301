# Task 057: Dark mode theme switcher (Light / Dark / System) with saved preference (D6KELE-93)

**Jira:** [D6KELE-93](https://dca-6301.atlassian.net/browse/D6KELE-93) (Task, 2 pts) · **Epic:** [D6KELE-85](https://dca-6301.atlassian.net/browse/D6KELE-85) UI Design · **Sprint:** 3 · **Owner:** unassigned · **Depends on:** task 050 (dark token values), tasks 054 and 055 (pages use tokens) · **Followed by:** task 058 (QA)

## Goal

Let users choose light, dark or the system setting, and remember the choice.

## Context

`theme.css` already has a `.dark` block and `@custom-variant dark`, but nothing ever adds the `dark` class. `next-themes` (0.4.6) is already a dependency and is used by `ui/sonner.tsx`. The language preference is kept in `localStorage` by `context/LanguageContext.tsx`. Follow that pattern.

## Decision

**The theme preference is saved per browser only (`localStorage`). It does not follow the user across devices.** No migration, model or API change. (Ryan, 2026-11-18: syncing across devices isn't needed.)

## Scope

- Wrap the app in `next-themes`' `ThemeProvider` (`attribute="class"`, `defaultTheme="system"`, `enableSystem`). It goes in the same place `LanguageProvider` is mounted.
- A theme control in the AppShell header/sidebar next to the language switch: Light / Dark / System, with lucide icons (`Sun`, `Moon`, `Monitor`), bilingual labels and an `aria-label`. Also reachable on the Login/Register pages, which are outside AppShell.
- No flash of the wrong theme on load. `next-themes` injects a script, but check it with the Vite build and Passenger serving `index.html`.
- Review the existing `.dark` values in `theme.css` (they are stock shadcn values) together with the task 050 accents, so cards, borders, inputs and the sidebar have enough contrast.
- `ui/chart.tsx` (Recharts), Radix portals (dialog, popover, dropdown, sheet) and `sonner` toasts follow the theme.

**Out of scope:** per-page dark fixes beyond the shell (task 058). Saving the preference to the user's account (decided against, see above).

## Acceptance criteria

1. Switching theme updates the whole app immediately, with no reload.
2. The choice survives reload and logout/login in the same browser. "System" follows an OS change live.
3. No flash of the light theme when loading in dark mode (check a hard reload on the production build).
4. The control works by keyboard and screen reader, in English and Korean.
5. `cd GG/Frontend && npm run lint && npm run verify` pass. Checked in the browser in English and Korean at 360 px wide with no horizontal scroll.

## Refs

`src/styles/theme.css` · `context/LanguageContext.tsx` · `components/ui/sonner.tsx` · `components/AppShell.tsx`
