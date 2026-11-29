# Task 054: Move v5 pages to theme tokens, part 1: app shell, auth, profile and social pages (D6KELE-90)

**Jira:** [D6KELE-90](https://dca-6301.atlassian.net/browse/D6KELE-90) (Task, 3 pts) · **Epic:** [D6KELE-85](https://dca-6301.atlassian.net/browse/D6KELE-85) UI Design · **Sprint:** 3 · **Owner:** unassigned · **Depends on:** task 050 (D6KELE-86) · **Must land before:** task 057 (dark mode)

## Goal

Make the inherited v5 pages draw their colors from the theme, so they match the new pages and can switch to dark mode.

## Context

The v5 pages hard-code Tailwind palette classes (`bg-white`, `bg-neutral-50`, `text-neutral-600`, `indigo-*`, `blue-*`, …). Rough counts of color classes: EditProfile 65, Profile 63, ViewProfile 57, CreateProfile 51, Discover 45, Register 35, AIAssistant 33, MyPartners 32, AppShell 28, Chat 25, Login 25. (AIAssistant is in part 2, task 055.)

## Scope

**Files:** `AppShell.tsx` (sidebar/nav/header), `Login.tsx`, `Register.tsx`, `CreateProfile.tsx`, `EditProfile.tsx`, `Profile.tsx`, `ViewProfile.tsx`, `Discover.tsx`, `MyPartners.tsx`, `Chat.tsx`, `UserAvatar.tsx` and other small shared components they use.

**How**
- Neutrals → semantic tokens: `bg-white` → `bg-card` / `bg-background`, `bg-neutral-50` → `bg-muted` or `bg-background`, `text-neutral-500/600` → `text-muted-foreground`, `border-neutral-200` → `border-border`, `bg-black/50` overlays → a shared overlay token.
- Brand and accent colors → the task 050 families (e.g. the `indigo` call-to-action → `primary` or `accent-blue`, as the guide says).
- Where a raw `<button>` / `<input>` duplicates `components/ui/button` / `input`, switching to the component is in scope **only** if the result looks the same. Otherwise note it for later.
- Keep the current look in light mode. This is a refactor, not a redesign. Before and after screenshots go in the PR.

**Out of scope:** files in part 2 (task 055), layout and clipping fixes (task 053), the dark-mode switcher (task 057).

## Acceptance criteria

1. A grep for palette classes (`(bg|text|border|from|to|ring)-(neutral|gray|slate|stone|zinc|indigo|blue|…)-[0-9]+`) finds nothing in the listed files. Exceptions must be justified in a code comment (e.g. a brand logo color).
2. In light mode the pages look the same or better (screenshots in the PR).
3. Adding `class="dark"` to `<html>` by hand makes these pages readable (the full dark QA is task 058).
4. `cd GG/Frontend && npm run lint && npm run verify` pass. Checked in the browser in English and Korean at 360 px wide with no horizontal scroll.

## Refs

`src/styles/theme.css` · task 050 color guide in `docs/design/ui-spec.md`
