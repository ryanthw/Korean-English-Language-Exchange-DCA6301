# Task 050: Accent color tokens (light + dark) and a color usage guide (D6KELE-86)

**Jira:** [D6KELE-86](https://dca-6301.atlassian.net/browse/D6KELE-86) (Task, 2 pts) · **Epic:** [D6KELE-85](https://dca-6301.atlassian.net/browse/D6KELE-85) UI Design · **Sprint:** 3 · **Owner:** unassigned

## Goal

Give the app a small, named color palette that every other UI ticket can use, so color comes from `theme.css` instead of hard-coded Tailwind classes. **Do this first:** tasks 051, 054, 055 and 057 depend on it.

## Context

`GG/Frontend/src/styles/theme.css` has only greys, `--primary` (near-black), `--destructive` and `--chart-1…5`. There is no named accent, success or warning color. As a result, the dashboard is all `bg-muted`, and the v5 pages hard-code `indigo-*`, `blue-*`, `orange-*` and so on. `docs/design/ui-spec.md` says "Use tokens, not hex values."

## Scope

- Add about 5–6 accent families to `:root` **and** `.dark`, each with a strong and a soft version, e.g. `--accent-blue` / `--accent-blue-soft` / `--accent-blue-foreground` (final names are up to the plan). Suggested families: blue, green, orange, purple, gold/amber, plus semantic `--success` / `--warning` / `--info`.
- Map them in `@theme inline` so Tailwind classes exist (`bg-accent-blue-soft`, `text-accent-blue`, …).
- Check contrast: foreground on soft background, and strong color on card background, ≥ 4.5:1 for text (≥ 3:1 for icons and large text) in **both** light and dark.
- Add a short "Color tokens" section to `docs/design/ui-spec.md`: which family means what (e.g. streak = orange, learning = green, social = blue, achievements = gold, tutor = purple), when to use soft vs strong, and "never color alone".
- Optional: a dev-only swatch page (behind `import.meta.env.DEV`) to eyeball tokens in both themes.

**Out of scope:** changing any component to use the tokens (tasks 051–058 do that). Don't change the existing `--primary` / `--muted` values.

## Acceptance criteria

1. The new tokens exist in light and dark and compile to Tailwind classes.
2. A contrast table for every foreground/background pair is in the PR, and every pair passes.
3. `ui-spec.md` has the color guide.
4. `cd GG/Frontend && npm run lint && npm run verify` pass. Checked in the browser in English and Korean at 360 px wide with no horizontal scroll.

## Refs

`src/styles/theme.css` · `docs/design/ui-spec.md` → Design system, Responsiveness and accessibility
