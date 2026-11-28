# Plan: Task 054, move v5 pages to theme tokens, part 1 (D6KELE-90)

**Status:** approved with the recommendations for Q1–Q5 (2026-11-27); implemented, see Results. Task file: [`054-theme-tokens-v5-part1.md`](054-theme-tokens-v5-part1.md). Branch: `task/054-theme-tokens-v5-part1` (from `main`, number not claimed on origin as of 2026-11-27).

## Findings

**Scope size.** Palette-class counts in the listed files today (every `bg|text|border|from|to|via|ring|…-<palette>-N` plus `bg|text|border-white|black`):

| File | Count | File | Count |
|---|---|---|---|
| Profile | 91 | Discover | 55 |
| EditProfile | 87 | MyPartners | 41 |
| ViewProfile | 71 | Register | 42 |
| CreateProfile | 65 | AppShell | 35 |
| Chat | 32 | Login | 30 |
| UserAvatar | 1 | **Total** | **~550** |

**Most common classes** (all 11 files): `text-neutral-700` 67, `border-neutral-300` 51, `focus:ring-blue-500` 40, `text-neutral-500` 36, `bg-white` 35, `text-neutral-600` 32, `text-white` 31, `text-neutral-900` 28, `border-neutral-200` 25, `bg-blue-600` 17, `text-neutral-400` 12, `text-blue-600` 12, `text-violet-600` 9. The long tail is red/violet/purple/pink/sky/amber/green and a few gradients.

**Tokens do not map 1:1 to the current look.** These affect "keep the light look":

- `--primary` is near-black (`#030213`), **not blue**. The task's "indigo CTA → `primary`" would turn every blue button black. The color guide (`ui-spec.md`) says primary v5 buttons use **`accent-blue`**, so `bg-blue-600 text-white` → `bg-accent-blue text-accent-blue-foreground` (same hue, blue-600 in light).
- `--input` is `transparent`; `border-neutral-300` on inputs (51 uses) cannot become `border-input`. `--border` is `rgba(0,0,0,.1)` (lighter than neutral-300, about neutral-200).
- `--muted-foreground` is `#717182`. neutral-500/600/700 would all collapse onto it or onto `foreground`; the grey scale has fewer steps than the 5 shades in use.
- No overlay token exists (`bg-black/40` ×3 in scope; `ui/dialog` has its own inline overlay).
- Palette classes also live in `ui/*` (`alert-dialog`, `badge`, `button`, `dialog`, `drawer`, `sheet`) and in files outside this ticket (`Schedule`, `Games`, `AIAssistant`, `tutor/*`, …). Those are task 055's, except any `ui/*` file a listed page needs, which I will note rather than edit unless trivial.
- PR #67 (task 051) is open and edits `dashboard/*`, `ui/progress.tsx`, new `ui/tone.ts`, and `docs/design/ui-spec.md`. No overlap with my files, so it should merge cleanly. I will rebase onto `main` before opening the PR.
- Jira shows an open PR on D6KELE-90 but there is none for 054 (it is PR #64, a different ticket, probably linked by mistake). Nobody else is working on this.

## Proposed mapping

| Today | Becomes | Look change in light mode |
|---|---|---|
| `bg-white` | `bg-card` (surfaces) / `bg-background` (page) | none (both `#fff`) |
| `bg-neutral-50` / `-100` | `bg-muted` or `bg-background` by role | `muted` is `#ececf0`, a little darker than neutral-100; page backgrounds use `bg-background` |
| `text-neutral-900/800` | `text-foreground` | none |
| `text-neutral-700/600/500` | `text-foreground` (700) / `text-muted-foreground` (600, 500) | 500 and 600 become one grey; see Q1 |
| `text-neutral-400/300` | `text-muted-foreground` (+ `opacity-` only if needed) | slightly darker; see Q1 |
| `border-neutral-200` | `border-border` | none visible |
| `border-neutral-300` (inputs) | `border-border` | slightly lighter; see Q2 |
| `focus:ring-blue-500` | `focus:ring-ring` | ring becomes the grey `--ring`; see Q3 |
| `bg-blue-600` `hover:bg-blue-700` `text-white` | `bg-accent-blue` `hover:bg-accent-blue/90` `text-accent-blue-foreground` | none |
| `text-blue-600/700` | `text-accent-blue` | none |
| `bg-blue-50`, `bg-sky-50`, `border-sky-100` | `bg-accent-blue-soft` / `border-border` | none |
| `violet`/`purple`/`indigo` | `accent-purple` family (tutor meaning) or `accent-blue` where it is a generic action; decided per use | small |
| `red-*` | `destructive` / `bg-destructive text-destructive-foreground`; soft backgrounds `bg-destructive/10` | small (`#d4183d` vs red-600) |
| `yellow-400` stars, `amber-*` | `accent-gold` | small |
| `green-*` | `success` / `accent-green` | small |
| `bg-black/40` overlays | `bg-black/50` (what `ui/dialog` uses) via one shared class constant, or a `--overlay` token; see Q4 | none |
| `text-white` on photos/gradients | kept with a comment when on a photo; else `text-accent-*-foreground` | none |
| `ring-stone-200`, `border-white` on avatars | `ring-border`, `border-card` | none |

Raw `<button>` / `<input>` are swapped for `components/ui/*` **only** where the output is visually identical (task rule). Otherwise noted in the PR.

## Questions for the team

- **Q1: grey text shades.** The theme has two text greys (`foreground`, `muted-foreground`), the pages use five. Recommendation: neutral-900/800/700 → `foreground`, 600/500/400 → `muted-foreground`. Light mode then shows a slightly stronger secondary text and a slightly darker 400/300 (placeholders, icons). Alternative: add one `--muted-foreground-subtle` token. I recommend no new token.
- **Q2: input borders.** Recommendation: `border-border` everywhere (a touch lighter than today). Alternative: define `--input` as a visible grey, but that changes `ui/input`, `ui/select`, etc. for all pages, including task 055's.
- **Q3: focus ring.** Recommendation: `focus:ring-ring` (neutral grey) like the `ui/*` components. Alternative: `focus:ring-accent-blue`, keeping today's blue. I would keep blue for form fields (`focus:ring-accent-blue/50`) to satisfy "looks the same", and say so in the PR.
- **Q4: overlays.** Recommendation: add `--overlay: rgb(0 0 0 / 0.5)` and `bg-overlay` in `theme.css` (the task text asks for a shared overlay token), used by the 3 places in scope. Part 2 can adopt it.
- **Q5: auth-page gradients** (`from-blue-50 via-purple-50 to-pink-50`, `from-blue-600 to-purple-600`). Recommendation: keep the gradient look by using `from-accent-blue-soft via-accent-purple-soft to-accent-gold-soft` (pink has no token) and `from-accent-blue to-accent-purple` on the button. The pink tint becomes gold-soft, a small visible change. Alternative: flat `bg-background` / solid `accent-blue` (a redesign). Which do you prefer?

## Steps (each one keeps the app running)

1. `theme.css`: add `--overlay` and its Tailwind color mapping (Q4). Add a short note to `ui-spec.md` listing the neutral → token mapping so part 2 follows the same rules.
2. `AppShell.tsx` (header, bottom nav, logout modal) and `UserAvatar.tsx`.
3. `Login.tsx`, `Register.tsx`.
4. `CreateProfile.tsx`, `EditProfile.tsx`, `Profile.tsx`, `ViewProfile.tsx`.
5. `Discover.tsx`, `MyPartners.tsx`, `Chat.tsx`, plus small shared components they render if they hold palette classes in listed files' render path (listed in the PR).
6. Final grep over the listed files and the exceptions list (each with a code comment).

I will commit per step. Mechanical swaps are done with a scripted sed over each file, then reviewed by diff, since the same ~15 patterns cover most hits; role-dependent cases (`bg-neutral-50`, violet/purple, red) are done by hand.

## Verification

- **AC1 grep** (saved in the PR): `grep -nE "(hover:|focus:|disabled:)?(bg|text|border|from|to|via|ring|divide|fill|stroke|outline|placeholder)-(neutral|gray|slate|stone|zinc|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-[0-9]+|(bg|text|border)-(white|black)"` over the listed files must be empty except commented exceptions.
- **AC2:** before/after screenshots of every listed page at 1280×800 in light mode (existing build on `main` vs. this branch), EN. Compared side by side; differences called out in the PR.
- **AC3:** add `class="dark"` to `<html>` by hand in devtools and screenshot each page; check for white boxes, unreadable text, invisible borders.
- `cd GG/Frontend && npm run lint` (must pass) and `npm run verify`. `verify` already fails on `main` with 63 `tsc` errors (see the 053 plan); I will diff the error list and confirm it does not grow. `npm run check:contrast` if I change any token.
- Browser check in English and Korean at 360 px with no horizontal scroll (colors only, but class swaps can change borders and widths).
- No backend, migration or API changes; no new strings. The frontend has no test runner and I will not add one.

## Risks

- **Subtle light-mode drift** from the grey collapse (Q1/Q2). Mitigated by the screenshot comparison and by calling out each drift in the PR.
- **Big mechanical diff (~550 lines)** is hard to review. Mitigated by per-file commits and the mapping table above in the PR body.
- **Merge conflicts** with other open frontend work in the same files (task 053 already merged; PR #64/#65/#66 touch journal/tutor/badges). I will fetch before each commit.
- **Dark mode is not complete** after this ticket (AC3 is "readable", not QA'd); dark QA is task 058.

## Notes outside this ticket

- Palette classes remain in `ui/alert-dialog`, `ui/badge`, `ui/button`, `ui/dialog`, `ui/drawer`, `ui/sheet` and in part-2 files. Not touched here unless a listed page renders them with a visible bug.
- Jira D6KELE-90 shows a linked open PR that belongs to D6KELE-76 (PR #64).

## Results (2026-11-27)

Q1–Q5 went with the recommendations. Mapping decisions made while implementing (small, reversible):

- `bg-neutral-50` (page and info boxes) → `bg-muted/50`, which stays close to the old off-white against `bg-card`.
- Disabled solid buttons: `disabled:bg-muted-foreground/50`.
- Violet/purple/indigo → `accent-purple` (Discover, MyPartners, Chat prompts, Register links); the Discover hero gradient is `accent-purple → accent-blue`, the like button `destructive/70 → destructive` (pink has no token).
- Register's button gradient is `accent-purple → accent-blue` (was purple → pink) and its page gradient uses `accent-gold-soft` where it had pink, so Register looks warmer/creamier than before.
- Amber/yellow → `accent-gold` (strong shade is amber-700, so stars and the undo button are darker than before); green → `success`; sky → `info-soft`; red → `destructive`.
- Also converted three small shared components rendered by the listed pages: `PreferredPartnerGenderSelect`, `RequireAuthLayout`, `figma/ImageWithFallback`. `ConversationPrompts.tsx` is on task 055's list and was left alone.
- Added `--overlay` / `bg-overlay` to `theme.css`.

**Checks run:** AC1 grep over the 11 listed files plus the three shared components: 0 hits. `npm run lint` passes. `npm run build` passes. `tsc --noEmit`: 63 errors, the same count as `main` (none in the changed files), so `npm run verify` fails as on `main`. `npm run check:contrast`: all pairs pass. Login and Register rendered in headless Chrome at 1280×900 in light mode.

**Not yet done:** before/after screenshots of the logged-in pages (needs the backend and seeded data), the manual `class="dark"` check (AC3), and the EN/KO 360 px pass. These must be done before the PR is marked ready.

## Review fixes (2026-11-27, PR #72 review)

These replace the matching points in the Results above.

- Dark `--destructive` is now red-400 with a dark `--destructive-foreground` (was about 2.0:1 on the card). Both pairs are in `check:contrast`.
- Hover states that matched the resting color now differ.
- Empty commitment stars are `text-muted-foreground/30`.
- Wrapped the remaining English-only strings on Discover, Chat and View Profile in `t()`. This is an exception to the "no new strings" line under Verification. The Korean is a draft for Dr. Kim's review.
- Focus rings are solid `accent-*` / `destructive`, replacing the `/50` from Q3 (about 2.2:1 on white).
- Muted text sits on `bg-muted/30` (4.56:1) instead of `bg-muted/50`; the Private Profile badge uses `text-foreground`. Login and Register error banners use `bg-destructive/5`.
- Added the Step 1 mapping note to `docs/design/ui-spec.md`.
