# Plan: Task 055, move v5 pages to theme tokens, part 2 (D6KELE-91)

**Status:** draft, waiting for team review. Task file: [`055-theme-tokens-v5-part2.md`](055-theme-tokens-v5-part2.md). Branch: `task/055-theme-tokens-v5-part2` (from `main`). One PR, one commit per file group (decided by the ticket owner; the task file allows splitting but does not require it).

## Findings

**Scope size.** Palette-class counts today (every `bg|text|border|from|to|via|ring|divide|fill|stroke|placeholder-<palette>-N`, plus `white`/`black`):

| File | Count | File | Count |
|---|---|---|---|
| Games | 315 | AIAssistant | 42 |
| PostcardHub | 147 | AgoraCall | 37 |
| Schedule | 128 | Translator | 31 |
| GamesProfile | 45 | ConversationPrompts | 26 |
| IncomingCallNotifier | 12 | **Total** | **~780** |

Hex literals: `Schedule.tsx` ×2 (`bg-[#f8f9fa]` table header), `AIAssistant.tsx` ×1 (`accent = 'bg-[#7c3aed]'`), `PostcardHub.tsx` ×2 (`#d1d5db` selection outline). `lib/postcardAssets.ts` holds 20 hex/gradient values, all postcard/stamp **artwork** (paper, foil and stamp gradients). Those stay as is (task allows it); no UI chrome colors live there.

**Part 1 (task 054) is not on `main`.** It lives on `origin/task/054-theme-tokens-v5-part1` (PR #72, open). That branch adds `--overlay`/`bg-overlay` to `theme.css` and decides the neutral mapping (Q1–Q5 in its plan). This ticket says "same mapping rules as 054", so I follow them exactly and need `bg-overlay`. See Q1 below for how to sequence.

**Overlap with open work.** PR #71 (task 076, individual quests) edits `Games.tsx`. A 315-line class rewrite of that file will conflict with it. No other open PR touches the nine files.

**Schedule cell states are color-only today.** `cellClass` (availability grid) and `modalCellClass` (meeting-scheduling modal) return only background colors:

| State | Availability grid | Meeting modal |
|---|---|---|
| free for me | `bg-blue-600` | `bg-blue-600` |
| not available | `bg-neutral-100` | `bg-neutral-100` |
| meeting booked | `bg-red-600` | n/a |
| partner free | n/a | `bg-amber-400` |
| both free | n/a | `bg-fuchsia-600` |
| selected | n/a | `bg-red-600` + ring |
| highlighted slot | ring + `bg-blue-700` | n/a |

The legend is three color swatches. Acceptance criterion 2 needs a non-color cue, so this adds markup (see Q2). Cells are `h-5 sm:h-6` (20 to 24 px), so the cue has to be tiny.

**Games.** Each mode has a page gradient plus a hub card gradient:

| Mode | Hub card now | Page now | Proposed family (soft page, solid card) |
|---|---|---|---|
| Vocabulary / word match | `emerald-600 → green-600` | `orange-50 → neutral-50` (line 984) | `accent-green` |
| (mode at line 1403) | n/a | `blue-50 → neutral-50` | `accent-blue` |
| (mode at line 1935) | n/a | `yellow-50 → neutral-50` | `accent-gold` |
| (mode at line 2054) | `purple-600 → blue-600` | `purple-50 → neutral-50` | `accent-purple` |
| (mode at line 917) | `orange-500 → red-500` | n/a | `accent-orange` |

I will confirm the exact mode names and which page belongs to which hub card while reading the file; the table above is from grep and may be mismatched. The five families map one-to-one onto five modes, so each keeps a distinct color.

## Proposed mapping

Neutrals, blue, violet, red, amber, green and sky follow the 054 table unchanged (`bg-white` → `bg-card`, `text-neutral-500/600/400` → `text-muted-foreground`, `border-neutral-200/300` → `border-border`, `bg-blue-600 text-white` → `bg-accent-blue text-accent-blue-foreground`, `red-*` → `destructive`, `amber/yellow` → `accent-gold`, `green` → `success`/`accent-green`, `bg-black/40-50` → `bg-overlay`). Additions specific to this ticket:

| Today | Becomes |
|---|---|
| gradient hub cards (`from-X-600 to-Y-600` + white text) | `from-accent-X to-accent-Y text-accent-X-foreground` (solid pair stays distinct per mode) |
| page gradients (`from-X-50 to-neutral-50`) | `from-accent-X-soft to-background` |
| `fuchsia`, `pink`, `indigo`, `emerald`, `teal`, `cyan`, `lime` | nearest family (`fuchsia`/`pink` → `accent-purple` or `destructive/70` as 054 did; `indigo` → `accent-blue`; `emerald/teal/lime` → `accent-green`; `cyan` → `info`) |
| `bg-[#f8f9fa]` | `bg-muted/50` |
| `bg-[#7c3aed]` | `bg-accent-purple` (`text-accent-purple-foreground` where text sits on it) |
| `#d1d5db` outline (PostcardHub inline style) | `var(--border)` |
| Postcard/stamp artwork gradients | unchanged (artwork) |
| `text-white` on a photo or artwork | kept, with a comment |

## Questions for the team

- **Q1: base and sequencing.** 054 is still open (#72) and part 2 needs its `--overlay` token and mapping. Options: (a) wait for #72 to merge, then rebase and add nothing to `theme.css`; (b) branch from #72 now and rebase after it merges; (c) re-add `--overlay` here. **Recommend (b):** start now, no duplicate token, rebase before opening the PR. If 054 changes review feedback mapping, I follow it.
- **Q2: non-color cue on Schedule cells.** Cells are 20 to 24 px tall. Options: (a) a small icon per state (check = free, X = busy, dot or person = partner, both = check-check) plus `aria-label`s and a legend that shows the same icons; (b) a CSS pattern (diagonal stripes for busy, dots for partner) plus legend; (c) text letters. **Recommend (a)**, using lucide icons already in the app, with `aria-label` and `title` on each cell via `t()`. Needs two new bilingual strings per state (labels), reviewed by Dr. Kim like any Korean copy. Icons also solve the "ring-only" highlight, which is the weakest cue today.
- **Q3: Schedule state colors.** Proposed: free-for-me `accent-blue`, booked meeting `destructive`, partner-free `accent-gold`, both-free `accent-purple` (was fuchsia), selected `destructive` + ring, empty `bg-muted`. Booked and selected share red today and keep sharing it. OK, or should "both free" use `accent-green` (reads as "go")? **Recommend green for both-free**, since fuchsia has no token and green already means progress/success.
- **Q4: Games color assignment.** Which family each game uses is a visible choice. The table above is my proposal: it keeps today's hue per mode where a family exists. Please veto any pairing.
- **Q5: Games page background when moving to `to-background`.** Today pages fade to `neutral-50`, a hair off-white. `to-background` is pure white. Recommend `to-muted/50` to keep the fade. (Same call 054 made for `bg-neutral-50`.)
- **Q6: raw `<button>`/`<input>` → `ui/*`.** Same rule as 054: only if the output is visually identical, otherwise noted in the PR. Confirm.

## Steps (each keeps the app running, one commit each)

1. Rebase base per Q1. No `theme.css` change unless a token is missing.
2. `IncomingCallNotifier.tsx`, `AgoraCall.tsx`, `ConversationPrompts.tsx`, `Translator.tsx`, `AIAssistant.tsx` (smallest, mostly neutrals/blue/purple).
3. `Schedule.tsx` (+ cell state cues from Q2/Q3, new strings, legend). Pure helper for state → classes/icon/label extracted so it can be unit-checked.
4. `GamesProfile.tsx`, then `Games.tsx` (largest; fetch before starting, expect PR #71 conflicts).
5. `PostcardHub.tsx` (UI chrome only, artwork kept; note artwork that looks wrong on dark for task 058).
6. Final grep over all nine files and the exceptions list; each exception gets a code comment.

Mechanical swaps use a scripted sed per file (same ~15 patterns), reviewed by diff; role-dependent classes are edited by hand. No game logic, layout or clipping changes.

## Verification

- **AC1 grep** (same as 054, saved in the PR body) over the nine files must be empty except commented exceptions (postcard artwork, photo overlays).
- **AC2:** Schedule cell states checked by turning on a grayscale filter in devtools (every state still distinguishable) and by reading the `aria-label`s.
- **AC3:** add `class="dark"` to `<html>` by hand; screenshot each page; look for white boxes, unreadable text, invisible borders.
- **AC4:** smoke test each game mode once (needs backend + seeded user; if unavailable, I will say so explicitly).
- `cd GG/Frontend && npm run lint` (must pass) and `npm run verify`. `verify` already fails on `main` with 63 `tsc` errors; I will diff the error list and confirm it does not grow. `npm run check:contrast` if any token changes.
- Browser check in English and Korean at 360 px, no horizontal scroll.
- Before/after screenshots of each page in light mode in the PR.
- The frontend test runner (task 075, PR #70) is not merged. If it lands first, I add a small test for the Schedule state helper; otherwise none.
- No backend, migration or API changes.

## Risks

- **Large mechanical diff (~780 lines).** Mitigated by per-file-group commits and the mapping table in the PR body.
- **Conflict with PR #71 in `Games.tsx`** and with #72 if its mapping changes. Fetch before each commit.
- **Games identity shift.** `fuchsia`/`pink`/`indigo` gradients have no exact token; some cards will shift hue slightly. Called out in the PR.
- **Tiny cells.** Icons at 20 px height may crowd on a 360 px grid; checked at 360 px, fallback is dot markers.
- **Dark mode is "readable", not QA'd** (task 058).

## Notes outside this ticket

- Palette classes remain in `ui/*` and `tutor/*`; not touched.
- Local working tree has an unrelated uncommitted change to `GG/Backend/src/Service/gameConfig.js`. Not part of this task and not committed here.
