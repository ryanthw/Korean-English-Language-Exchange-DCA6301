# Plan: Task 051, color the Home Dashboard cards (D6KELE-87)

**Status:** approved; implemented in PR #67. The team's answers are in "Decisions (recorded in review)" at the end.

## Findings

1. Task 050 is merged. `theme.css` has the five families (blue, green, orange, purple, gold) with `-soft`, strong and `-foreground` tokens, plus `success`/`warning`/`info` aliases, in `:root` and `.dark`. Tailwind classes such as `bg-accent-green-soft` and `text-accent-orange` already exist. `docs/design/ui-spec.md` → "Color tokens" is the guide the ticket refers to.
2. There is **no** color in `components/dashboard/` today. Icons are `text-muted-foreground`, icon chips are `bg-muted` (`StatTile`, `StreakCard` chip uses `text-primary`, `BadgeIcon`, `ActivityFeed` system icon, `RecommendationsSection` chip, `QuickLinks` icons).
3. The dashboard has **11 widgets**, not just the 8 in the ticket's table: Profile (`ProfileSummaryCard`) and For you (`RecommendationsSection`) are not in the mapping. AC1 says "every widget", so they need a decision (D2).
4. `TrendsPlot` uses `--chart-1` / `--chart-2`, which are **not** accent tokens (light `chart-1` is orange, dark `chart-1` is blue, so the same series changes hue between themes). The ticket says to match the series to the tokens.
5. `ui/progress.tsx` hard-codes `bg-primary/20` (track) and `bg-primary` (fill). `AnimatedProgress` (used by `MilestonesCard` and `LevelProgressBar`) forwards props to it, so a `tone` prop can be added in one place.
6. Tailwind only generates classes it can see as whole strings, so tone → class maps must be literal strings (no `` `bg-accent-${tone}-soft` ``).
7. `check:contrast` only covers strong/card, strong/soft and fg/strong. The ticket puts `text-muted-foreground` labels on soft tiles, which that script doesn't check (see D4).
8. The frontend has no unit-test runner, so checks are typecheck, lint, the contrast script and the browser.
9. `ui-spec.md` says **meetings are blue** (Social), but the ticket's recommendation example says **streak/meeting = orange (warning)**. Same family, two meanings (D1).

## Proposed changes (all in `GG/Frontend/src/app/components/dashboard/` unless noted)

No backend, API, schema, layout or animation changes. No new strings (the only new text is `aria-hidden` decoration), so `t()` doesn't apply.

1. **`tone.ts` (new).** `type Tone = 'blue' | 'green' | 'orange' | 'purple' | 'gold'` and one literal class map:
   `TONE = { blue: { soft: 'bg-accent-blue-soft', text: 'text-accent-blue', solid: 'bg-accent-blue' }, … }`.
   Every other file uses it, so there is one place that names the classes.
2. **`StatTile`:** optional `tone?: Tone`. With a tone: `bg-{soft}`, icon `text-{strong}`. Without: today's `bg-muted` / `text-muted-foreground`. Label and note text stay `text-muted-foreground` if D4 shows it passes; otherwise they become `text-foreground`.
3. **`CardIconBadge` (new, small):** `{ icon, tone }` renders a 28 px round chip (`bg-{soft} text-{strong}`) with an `aria-hidden` icon, placed before each `CardTitle`. Reuses the existing chip shape (`inline-flex … rounded-full`). The title text stays, so nothing is color-only.
4. **Widgets** (header badge + body accents):

   | Widget | Tone | Body change |
   |---|---|---|
   | Streak | orange | flame chip `bg-muted text-primary` → orange soft/strong |
   | Learning stats | green | 3 tiles `tone="green"`; level bar green (`AnimatedProgress tone`) |
   | Social stats | blue | 3 tiles `tone="blue"` |
   | Milestones | gold | `BadgeIcon` chip gold-soft; "Next up" bars gold |
   | Trends | see 6 | header badge: green |
   | Up next | blue | header badge only (rows already have avatars) |
   | Activity | per event, see 5 | header badge: blue |
   | Quick links | per link | icon color only; the buttons stay `outline` |
   | Profile | D2 | header badge |
   | For you | D2 / D1 | per-card accent, see 7 |

   Empty states (`DashboardEmptyState`) and loading skeletons stay neutral, as the ticket says.
5. **Activity feed:** a colored dot per event type via `activityTone(type)` in `activity.ts` (an exhaustive `Record<ActivityEventType, Tone>`, so a new type is a compile error): message / postcard / friend_request / meeting = blue, challenge / team_invite = green, badge_earned / quest_completed = gold. The dot is a small ring on the corner of the avatar or system icon (absolute, `aria-hidden`, no layout shift). The system-event icon chip takes the same tone. The existing unread dot (`bg-primary` + `sr-only` text) is unchanged; the type is already in the sentence, so the dot is decoration only.
6. **Trends:** `TrendsPlot` config uses `var(--accent-green)` for Activities and `var(--accent-gold)` for XP (gold = XP/levels per ui-spec). The Y-axis lines follow. Both pass 3:1 as graphics on white and on the dark card, and the tick text stays muted as it is today. This is also an improvement: the hues no longer swap between themes. `--chart-*` is left alone (other charts may use it; I'll grep before finishing).
7. **Recommendations:** `recommendationTone(reasonKey)` in `recommendations.ts`, exhaustive `Record<RecommendationReason, Tone>`. The card's icon chip uses it:

   | reasonKey | Tone |
   |---|---|
   | streakAtRisk | orange |
   | meetingSoon | orange (ticket) or blue (ui-spec), see D1 |
   | sayHi, findPartner | blue |
   | tryTutor | purple |
   | badgeClose, questActive | gold |
   | playGameToday, weakPronunciation | green |

   The action button stays the default solid button; it doesn't take the card's color.
8. **`ui/progress.tsx` and `AnimatedProgress`:** optional `tone?: Tone`. With a tone: track `bg-{soft}`-ish, fill `bg-{strong}`. Without: unchanged (`bg-primary`), so other `Progress` users are untouched. Because `ui/progress` is shared, I'll grep all callers first.
9. **`quickLinkItems.ts`:** each link gets a `tone` (Discover, Friends, Calls & meetings, Postcards, Profile = blue; Games = green; AI Tutor = purple). `QuickLinks` colors only the icon (`text-{strong}` on the outline button's white/card background, the pair 050 already verifies).
10. **`docs/design/ui-spec.md`:** add the per-widget mapping above under "Color tokens", so tasks 054/055 and later widgets follow it.

## Decisions needed (these affect what users see, so I'm not choosing them alone)

| # | Question | Options | My recommendation |
|---|---|---|---|
| D1 | Meeting-soon recommendation: orange (ticket: it's urgent) or blue (ui-spec: meetings are social) | a) orange b) blue | **a) orange**: the card is a time-sensitive nudge, same as streak-at-risk. Then add one line to ui-spec: "orange also means 'needs attention soon'" so the rule stays consistent |
| D2 | Tone for the two widgets the ticket doesn't map: Profile and For you | a) Profile blue, For you neutral header (its cards carry their own accents) b) both blue c) For you purple | **a)** |
| D3 | Trends series colors | a) Activities green, XP gold b) both from ticket-listed families other than that | **a)** |
| D4 | Verify label text on soft tiles | Extend `scripts/check-contrast.mjs` with `muted-foreground` on each `-soft` (light and dark), and use `text-foreground` for tile labels wherever a pair is under 4.5:1 | **Do it**, since AC1 requires it and the script is the team's tool. It is a small addition to a file task 050 owns |

## Test and verification plan

No test runner exists for the frontend (finding 8), so:

1. `cd GG/Frontend && npm run lint && npm run verify`: no new errors compared with `main`. The exhaustive `Record` types make a missing `reasonKey` / event type fail the typecheck.
2. `npm run check:contrast` (extended per D4): all pairs ≥ 4.5:1, output pasted in the PR.
3. AC4 grep: `grep -rnE '(bg|text|border|ring)-(red|orange|amber|yellow|green|emerald|blue|sky|indigo|violet|purple|pink)-[0-9]' src/app/components/dashboard` returns nothing.
4. Browser, dev server with `?fixture=1`: full, empty and "all card types" modes, in English and Korean, at 360 px (no horizontal scroll) and at desktop width. Skeletons checked via the loading state. Dark: spot-check by adding the `dark` class (switching is task 057), to confirm the tokens resolve.
5. Confirm "no color-only information": each tile, badge, dot and rec card still has its label/icon/sentence.
6. Confirm other `Progress` users (grep) look unchanged.
7. I can't run the app against real data without a DB; I'll say so in the report if I use only fixtures.

## Risks

- **Rec-card and activity colors multiply.** Up to 5 hues on one screen. Mitigation: soft tints on small chips only, never on whole cards; review the screenshot with the team.
- **Two dots in the activity row** (type dot and unread dot) could confuse. Mitigation: the type dot is a corner ring on the avatar, the unread dot stays at the row's right edge; easy to drop the type dot if it reads badly.
- **Dark soft backgrounds are saturated** (050 noted this). They pass contrast; task 057 can soften them.
- **Touching `ui/progress.tsx`** affects shared code; kept opt-in via `tone` so existing callers don't change.

## Git

Branch `task/051-dashboard-card-colors` (created locally, not pushed). The working tree also has an unrelated modified `GG/Backend/src/Service/gameConfig.js` and untracked `docs/qa/`; I will not commit those. Task number 051 is already assigned to this ticket in `docs/tasks/`, and no `task/051-*` branch exists on origin as of 2026-11-27.

## Decisions (recorded in review, 2026-11-29)

- **D1:** a) orange. The meeting-soon card is orange, and `ui-spec.md` says orange also means "needs attention soon".
- **D2:** a) Profile blue, For you neutral header (its cards carry their own accents).
- **D3:** a) Activities green, XP gold.
- **D4:** verified rather than added to the script. `muted-foreground` on the light blue, purple and info soft backgrounds is 4.39 / 4.36 / 4.39 (re-checked in review with a scratch copy of `check-contrast.mjs`; dark mode and the other families pass). Adding those pairs to the script would make it exit 1, so instead toned `StatTile`s use `text-foreground` for labels and notes, and the rule is in `ui-spec.md` → "Color tokens".
