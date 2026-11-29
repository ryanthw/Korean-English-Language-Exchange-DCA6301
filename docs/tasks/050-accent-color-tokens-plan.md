# Plan: Task 050, accent color tokens (D6KELE-86)

Status: **agent-proposed. The ticket owner, Ryan Walker, decided D1–D4 on 2026-11-19 (all as recommended) and approved the plan the same day. Implemented; see Results.**

## Findings

1. `src/styles/theme.css` defines only greys, `--primary`, `--destructive` and `--chart-1…5`. Tailwind classes come from the `@theme inline` block (Tailwind 4.1.12, `@tailwindcss/vite`). So any `--color-<name>` added there becomes `bg-<name>`, `text-<name>`, and so on.
2. **Name clash:** `--accent` already exists. It is shadcn's grey hover color, and 43 places use `bg-accent` / `text-accent-foreground` (menus, ghost buttons). In Tailwind v4, `--color-accent` and `--color-accent-blue` don't conflict, but `bg-accent` (grey) and `bg-accent-blue` (blue) look alike in code. See D1.
3. The most common hard-coded colors in the v5 pages are blue (180 uses, mostly `bg-blue-600` / `text-blue-600` / `bg-blue-700`), red (68), violet (64), then orange, indigo, amber and purple. Task 054 has to keep the light-mode look, so the strong colors reuse Tailwind 4's own palette values (OKLCH) where they pass contrast.
4. Some of those shades fail as text on white: `emerald-600`, `orange-600` and `amber-600` are under 4.5:1. Those families use the 700 shade for "strong". `blue-600` and `violet-600` pass and stay as they are. So the v5 blue buttons map exactly onto `bg-accent-blue text-accent-blue-foreground`.
5. `.dark` is missing `--input-background` and `--switch-background`, so those keep their light values in dark mode. That's for task 057 (it reviews the `.dark` values); I won't change it here.
6. `--chart-1` is already `orange-600` and `--chart-4` is `amber-400`. Charts are out of scope. Task 051 can point `TrendsPlot` at the accent variables.
7. The frontend has no unit-test runner (`build`, `typecheck`, `verify`, `lint`). Contrast is checked by a script (D4).
8. `import.meta.env.DEV` is already used for dashboard fixture mode (`HomeDashboard.tsx:58`), so a dev-only route follows existing practice.

## Decisions (ticket owner, 2026-11-19)

| # | Question | Decision |
|---|---|---|
| D1 | Token names | **`accent-<family>`**, as tasks 051/054/055 already say. `ui-spec.md` warns that plain `bg-accent` is the grey hover color, not a family |
| D2 | Tokens per family | **Three:** `--accent-X` (strong: icons, text, solid fills; ≥ 4.5:1 on card **and** on its soft background), `--accent-X-soft` (tinted background), `--accent-X-foreground` (text/icons on a solid `--accent-X` background, as with shadcn's `primary-foreground`) |
| D3 | `--success` / `--warning` / `--info` | **Aliases:** success = green, warning = orange, info = blue, each with `-soft` and `-foreground`. Errors keep using `--destructive` |
| D4 | Tooling | **Dev-only swatch page + a committed contrast script** that prints the PR table, so tasks 057/058 can rerun it |

## Token values

Families: **blue, green, orange, purple, gold** (the ticket's suggestion). Light values are Tailwind 4 palette colors, so v5 classes map onto them without a visible change.

| Family | Light strong | Light soft | Light fg | Dark strong | Dark soft | Dark fg |
|---|---|---|---|---|---|---|
| blue | blue-600 `oklch(0.546 0.245 262.881)` | blue-50 | white | blue-400 | blue-950 | `oklch(0.145 0 0)` |
| green | green-700 `oklch(0.527 0.154 150.069)` | green-50 | white | green-400 | green-950 | `oklch(0.145 0 0)` |
| orange | orange-700 `oklch(0.553 0.195 38.402)` | orange-50 | white | orange-400 | orange-950 | `oklch(0.145 0 0)` |
| purple | violet-600 `oklch(0.541 0.281 293.009)` | violet-50 | white | violet-400 | violet-950 | `oklch(0.145 0 0)` |
| gold | amber-700 `oklch(0.555 0.163 48.998)` | amber-50 | white | amber-400 | amber-950 | `oklch(0.145 0 0)` |

In dark mode the strong colors are light, so text on a solid accent is the dark card color. The values go into `theme.css` as literal `oklch(...)`, not `var(--color-blue-600)`, so the tokens don't depend on Tailwind's palette.

### Contrast (computed 2026-11-19, WCAG 2.x)

Card = `#ffffff` in light, `oklch(0.145 0 0)` in dark. Every pair needs ≥ 4.5:1.

| Family | L strong/card | L strong/soft | L fg/strong | D strong/card | D strong/soft | D fg/strong |
|---|---|---|---|---|---|---|
| blue | 5.26 | 4.82 | 5.26 | 7.51 | 5.58 | 7.51 |
| green | 4.94 | 4.72 | 4.94 | 11.15 | 8.40 | 11.15 |
| orange | 5.23 | 4.93 | 5.23 | 8.32 | 6.58 | 8.32 |
| purple | 5.88 | 5.36 | 5.88 | 6.94 | 5.36 | 6.94 |
| gold | 5.05 | 4.87 | 5.05 | 11.53 | 8.73 | 11.53 |

The soft backgrounds are the 50 shades. With the 100 shades, blue text on blue-100 came out at 4.31:1 (fails).

## Implementation (after approval)

1. **`GG/Frontend/src/styles/theme.css`**
   - `:root` and `.dark`: 15 family variables (5 × strong/soft/foreground) and 9 semantic aliases (`--success: var(--accent-green)`, `--success-soft`, `--success-foreground`, and the same for warning and info). The aliases go in a shared `:root, .dark { … }` rule. A custom property's `var()` is resolved where it is declared and children inherit the result, so an alias declared only on `:root` would stay light inside a nested `.dark` element (such as the swatch page's dark panel).
   - `@theme inline`: `--color-accent-blue: var(--accent-blue);`, … for all 24, so `bg-accent-blue-soft`, `text-accent-blue`, `text-success`, `bg-warning-soft`, and so on exist.
   - `--primary`, `--muted`, `--accent` and every other existing value stay the same.
2. **`docs/design/ui-spec.md`**: a "Color tokens" section after "Design system":
   - Meaning: streak = orange, learning = green, social/partners = blue, achievements/milestones = gold, AI tutor = purple. Status: success / warning / info, and `destructive` for errors.
   - Usage: soft for tile/badge backgrounds with strong text/icons on them; strong for icons, text and solid buttons, with `-foreground` on top.
   - Rules: never color alone (always an icon or label); no palette classes (`bg-orange-100`) in new code; `bg-accent` is the grey hover color.
   - How to rerun the contrast check.
3. **`GG/Frontend/scripts/check-contrast.mjs`** (+ `"check:contrast"` in `package.json`): reads `theme.css`, parses the `:root` and `.dark` values (OKLCH, hex, `var()` aliases), and prints a Markdown table of the pairs above, plus `muted-foreground` on card as a reference. Exits 1 if any pair is under 4.5:1. No dependencies. It parses only the formats `theme.css` uses and fails loudly on anything else.
4. **Swatch page** `GG/Frontend/src/app/components/dev/ColorSwatches.tsx`, lazy-loaded at `/dev/colors` and added to `routes.tsx` only when `import.meta.env.DEV`, outside auth. It shows two panels side by side (stacked at 360 px); the right one has `className="dark"` so it gets the `.dark` values without a theme switcher. Per family: soft tile with strong icon + text, solid chip with foreground text, strong text on card. Labels use `t()`. Production builds don't include the route or the chunk (checked in the build output).

No backend, API, schema or component restyling (tasks 051–058 do that).

## Verification

- `npm run check:contrast`: every pair passes. Its output goes in the PR.
- `cd GG/Frontend && npm run lint` and `npm run verify`: no new errors compared with `main`.
- `npm run build`, then grep `dist`/the build output for `ColorSwatches` / `dev/colors`: not present.
- Classes compile: the swatch page uses each new class, so a missing `@theme` mapping shows up as an unstyled swatch.
- Browser: `/dev/colors` in EN and KO at 360 px, no horizontal scroll. Light and dark panels look right. Spot-check `/home` and one v5 page to confirm nothing existing changed.

## Risks

- `npm run lint` may not be set up for `scripts/*.mjs` (Node globals). If it flags them, I'll add a small Node-globals override in the ESLint config rather than disable rules.
- The dark soft backgrounds (950 shades) are quite saturated against the near-black card. They pass contrast. Task 057 reviews dark values and can soften them.

## Results (2026-11-19)

Implemented as planned. Small details chosen during implementation:

- `eslint.config.js` got a block giving `scripts/**/*.{js,mjs}` Node globals (the risk above). Without it, `process` would be flagged as undefined.
- The contrast script also checks normal body text (`foreground`) on each soft background, and `muted-foreground` on card as a reference row.
- The swatch page has its own EN/한국어 button, because `/dev/colors` is outside AppShell.

Verification:

- `npm run check:contrast`: all 33 pairs pass in light and dark; lowest is `accent-green` on `accent-green-soft`, 4.72:1 (light). Same numbers as the table above.
- `npm run lint`: no findings.
- `npm run verify`: build passes. `tsc` reports 63 errors, the same count as `main` with these changes stashed, all in untouched v5 files (`AgoraCall.tsx`, `AppShell.tsx`, `PostcardHub.tsx`, `Schedule.tsx`, …). None in changed files.
- Production build: no `ColorSwatches` / `dev/colors` in `build/`. The built CSS has the new classes (e.g. `.bg-accent-blue-soft{background-color:var(--accent-blue-soft)}`).
- Browser: headless Chrome at 360 × 800, `/dev/colors` in EN and KO. `scrollWidth` = `clientWidth` = 360 (no horizontal scroll). Inside the nested `.dark` panel, `text-success` computes to the dark green (`oklch(0.792 0.209 151.711)`), which confirms the shared `:root, .dark` alias rule. I compared screenshots of both panels; they look right.
- `theme.css` diff is additions only (76 lines); no existing value changed, so existing pages are unaffected. I didn't click through the logged-in pages, since nothing they use changed.
