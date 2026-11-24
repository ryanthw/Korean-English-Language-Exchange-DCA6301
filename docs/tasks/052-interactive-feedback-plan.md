# Plan: Task 052, interactive feedback on the dashboard and AI tutor (D6KELE-88)

Status: **agent-proposed. The ticket owner, Ryan Walker, decided D1–D4 on 2026-11-19 (all as recommended) and approved the plan the same day. Implemented and verified (see Results).**

## Findings

1. **No dashboard card is clickable as a whole.** The click targets are:
   - the Quick links buttons;
   - the recommendation cards' own action and dismiss buttons;
   - the rows in Up next and Activity, which are `<Link>`s with `hover:bg-muted`;
   - the Social stats links and the "View all badges" link.

   On `/tutor`, the scenario cards are `<button>`s with a colour-only hover. The history rows are links.
2. **Nothing respects `prefers-reduced-motion` today, apart from two spots:**
   - `TypingIndicator` has `motion-reduce:animate-none`.
   - `TutorSummary` uses `motion-safe:`.

   Everything else ignores it:
   - The mic button uses `animate-pulse` with no opt-out.
   - Recharts 2.15.2 grows bars on mount and ignores the OS setting.
   - The `ui/button` component has `transition-all` with no opt-out.
3. **Progress bars:** `ui/progress` already transitions `transform`, but it renders at its final value, so the fill never animates on load. Only the dashboard uses it (`LevelProgressBar`, `MilestonesCard`).
4. **Count-up timing:** `useDashboardSummary` sets `loading` only until the first summary arrives. Later requests (range change, refetch) set `refreshing` and keep the data. So "a widget mounts its loaded body after the skeleton" means first load, and refetches only change props. A count-up that runs on mount only therefore fits "first load, not refetch" without extra state.
5. **Trends chart:** the range options are 7d / 30d / all (there's no 90d). During a range change the chart shows a skeleton until the range arrives (task 024 D6).
6. **Tutor chat pending bubble:** the pending learner bubble (`pendingText`) is replaced by the saved message (a new key) when the reply arrives. If every newly mounted bubble animated, the learner's own bubble would play twice.
7. `motion` 12.23.24 is installed and used by v5 pages (`motion/react`). `tw-animate-css` is imported in `tailwind.css`. No new libraries are needed.

## Decisions (ticket owner, 2026-11-19)

| # | Question | Decision |
|---|---|---|
| D1 | Trends range transition | **Keep the skeleton.** The new chart fades in and its bars grow (Recharts' own animation), all instant under reduced motion. Task 024 D6 stands |
| D2 | Where lift/press goes | **Only real click targets.** Quick links and scenario cards get a lift and a press; the buttons and rows get press feedback. Recommendation cards don't lift, because only their button is clickable |
| D3 | Streak flame | **One pulse (~600 ms)** when the card first shows "Practiced today". No loop |
| D4 | Mic while listening | **An expanding ring** behind a solid button, replacing the whole-button pulse. Static ring under reduced motion. The Stop icon and "Listening…" label stay |

## Final list

**Shared (`src/app/components/motion/`)**
- `motionPresets.ts`: durations (`FAST` 150 ms, `BASE` 250 ms, all ≤ 300 ms) and the easing.
- `useMotionSafe()`: wraps `motion`'s `useReducedMotion()` and returns `{ reduced, transition(t) }`. Under reduced motion every transition is `{ duration: 0 }`, so opacity fades are instant too. (`MotionConfig reducedMotion="user"` would still fade opacity, and AC2 says nothing animates.)
- `FadeIn`: a `motion.div` with opacity 0→1 in `BASE`, opacity only, so nothing moves the layout.
- `CountUp`: animates a number from 0 to `value` once, on mount, with `animate()` from `motion`. The animated digits are `aria-hidden`, and an `sr-only` span holds the final formatted value, so screen readers never hear the intermediate numbers. Later `value` changes are shown as they are. Formatting goes through the existing `formatNumber(n, language)`.
- CSS feedback uses Tailwind: `motion-safe:transition-[transform,box-shadow]`, `motion-safe:hover:-translate-y-0.5 hover:shadow-md`, `motion-safe:active:scale-[0.98]`. The existing `focus-visible:ring` stays on every target.

**Dashboard**
| Item | Change |
|---|---|
| Quick links | Lift + shadow on hover, press scale, focus ring (from `Button`) |
| Recommendation, Up next, Activity, Social links | Press scale on buttons and row links (`motion-safe:active:scale-[0.98]`). Rows keep their `hover:bg-muted` |
| Recommendation dismiss | `AnimatePresence` + `motion.li layout`: the dismissed card fades and collapses (height + opacity, `BASE`), and the others slide into its place. A failed dismiss brings the card back with the same fade-in. The last dismiss crossfades to the empty state |
| Stat values | `CountUp` in Learning stats (words, games, pronunciation score) and Social stats (friends, messages, calls), on first load only (finding 4). Not used on XP text or the streak label: they're sentences, not bare numbers |
| Progress bars | Level and milestone bars fill from 0 on mount (render `value=0`, then the real value on the next frame). `ui/progress` gets `motion-reduce:transition-none` and a 300 ms duration instead of the default `transition-all` |
| Skeleton → content | Each widget's loaded body is wrapped in `FadeIn` (opacity only). Each card already has the same `min-h` for skeleton and loaded states, so there's no layout shift |
| Trends | D1: the plot fades in with `FadeIn`. `TrendsPlot` gets `isAnimationActive={!reduced}` and `animationDuration={300}` on both bars |
| Streak | D3: when `practicedToday`, the flame chip scales 1 → 1.15 → 1 once (~600 ms, the only effect over 300 ms, since it's decoration and not UI feedback). Skipped under reduced motion |

**Tutor**
| Item | Change |
|---|---|
| Message bubbles | Fade + 8 px slide up (`BASE`). History loaded with the session appears instantly (finding 6). New tutor replies, the typing indicator and the pending learner bubble animate. The saved learner message that replaces the pending bubble doesn't animate again. Done with an `animateIn` prop on `TutorMessageBubble`, set by `TutorChat` from the ids present after load |
| Mic | D4: remove `animate-pulse` from the button and add an `aria-hidden` ring behind it (`motion-safe:animate-ping`, static under reduced motion). The "Listening…" dot gets `motion-reduce:animate-none` |
| Speaker toggle | Press scale. It's a ghost `Button`, so this is the same class as other buttons |
| Scenario cards (`/tutor`) | Lift + shadow on hover, press scale. The existing colours stay (colours are task 055) |

## Implementation (after approval)

1. Add `components/motion/*` (presets, `useMotionSafe`, `FadeIn`, `CountUp`).
2. Dashboard: change `StatTile` callers to `CountUp`; `RecommendationsSection` (AnimatePresence); `LevelProgressBar` / `MilestonesCard` fill-from-0 (a small `useMountedValue` in `motion/`); `ui/progress` duration and reduce; `FadeIn` in every widget's loaded branch; `TrendsPlot` animation props; `StreakCard` pulse; press/lift classes on Quick links and the row links.
3. Tutor: `TutorMessageBubble` `animateIn`, `TutorChat` initial-id set, `TypingIndicator` fade, `MicButton` ring, scenario card classes.

No backend, API, schema or copy change. No new strings.

## Tests

The frontend has no unit-test runner. The new helpers are small and checked by hand (below).

## Verification

- `cd GG/Frontend && npm run lint` and `npm run verify`: no new errors compared with `main`.
- `/home?fixture=1` (full, empty, all card types) and `/tutor` in EN and KO at 360 px, no horizontal scroll. Mouse, keyboard (Tab + Enter/Space shows the press state and focus ring) and touch emulation for each item (AC1).
- DevTools → Rendering → `prefers-reduced-motion: reduce`: reload both pages and check that nothing moves or fades. Count-ups show the final value, bars are full, there's no ring animation and no Recharts growth (AC2).
- 4× CPU throttle at 360 px: dismissing a card, the first dashboard load and sending a tutor message have no visible jank (AC3). The Performance panel is checked for layout shifts on load.
- The tutor chat needs the backend and a Gemini key. If no key is available, the bubble animation is checked with the pending bubble and typing indicator only, and the report says so.

## Risks

- `motion.li layout` inside a grid whose column count changes (3 → 2 → 1 cards) can look jumpy. If it does, I'll keep the column count fixed during the exit animation and switch it after.
- `animate-ping` on a ring scales to 2× its size. It's `pointer-events-none` and clipped by nothing, but I'll check that it doesn't cause horizontal scroll at 360 px.
- Six `CountUp`s run at once on first load. Each writes its digits straight to a ref's `textContent` from `animate()`'s `onUpdate`, with no React state, so there are no re-renders while counting. It still gets the 4× throttle check.

## Results (2026-11-19)

Implemented as planned, with these changes:
- The recommendation dismiss uses `AnimatePresence mode="popLayout"`: the exiting card fades and scales out (opacity + scale, not the height collapse in the Final list) while it is already out of the flow, so the other cards slide into place even when the column count changes (this settles the grid risk above). After the last dismiss the empty state fades in.
- The press and lift classes live in `motionPresets.ts` as `PRESS_CLASS` / `LIFT_CLASS`. They use `transition-all duration-150 motion-reduce:transition-none` rather than the `motion-safe:transition-[transform,box-shadow]` in the Final list, so hover colours and shadows also stop fading under reduced motion.
- The fill-on-mount hook the Implementation step calls `useMountedValue` is named `useFillOnMount` (in `useMotionSafe.ts`).
- `CountUp` writes digits to the DOM from `animate()` (no React state per frame); `useLayoutEffect`, so the final value never flashes first.
- Fill-on-mount bars: `ui/progress` takes an optional `indicatorValue`, so `aria-valuenow` is the real value from the first render while the bar animates. `AnimatedProgress` wraps it.
- **Addition:** `ui/skeleton` gets `motion-reduce:animate-none`. Its pulse otherwise breaks AC2 while widgets load. Only the dashboard and tutor use it.
- Disabled scenario cards get `disabled:pointer-events-none`, so they don't lift on hover.

Static checks: `npm run lint` passes; `tsc` 63 errors, the same as `main`, none in changed files.

Claude in Chrome (your Chrome, dev servers, local test account; window at 500 px, the Chrome minimum, with 360 px checked in a same-origin iframe):

| Item | Result |
|---|---|
| Count-up | 0 → final in about 290 ms; the sr-only copy holds the final value |
| Level/milestone bars | fill from empty in about 350 ms |
| Streak flame | one pulse 1 → 1.15 → 1 over about 600 ms, then still |
| Trends range change | skeleton during the 600 ms fixture load, then fades in |
| Dismiss | fades out in about 200 ms, removed by 280 ms; the next card slides up 118 px; 10 → 9 cards |
| Quick link / scenario card hover | `translate: 0px -2px` + `shadow-md` under a real mouse hover |
| Keyboard | Tab to a quick link: `:focus-visible` and visible ring |
| Press (`:active`) | not testable from the extension (it can't hold the mouse down); the rule is in the compiled CSS |
| Tutor bubbles | pending learner bubble and typing indicator fade + slide in (about 190 ms); the saved learner message doesn't animate again; the tutor reply animates (about 230 ms); after a reload, history shows with no animation |
| Mic | while listening: ring `ping` centred on the button, button has no animation, still clickable, label "Stop and send" |
| 360 px | no horizontal scroll on `/home?fixture=1` (loaded, all card types, after dismiss) and `/tutor`, in EN and KO |
| Console | no errors on the tutor chat page |

Headless Chrome via DevTools Protocol at 360 × 800 (mobile emulation, local test account, `/home?fixture=1` and `/tutor`):

| Pass | Result |
|---|---|
| EN, `prefers-reduced-motion: reduce` (AC2) | counts show the final value on the first frame; bars at their final width with `transition-property: none`; no hover translate or press scale; dismiss removes the card in one frame with no partial opacity; scenario cards don't lift; `document.getAnimations()` has nothing running after load |
| KO, reduced motion | same as EN |
| EN, normal motion, 4× CPU throttle (AC3) | count-up, bar fill, lift (`0px -2px`) and press (`scale 0.98`) all run; dismiss at about 60 fps (17 frames, median 17 ms, longest gap 21 ms) and done at 291 ms (275 ms unthrottled). An earlier throttled run took 422 ms once; the rerun didn't repeat it |
| All passes | keyboard Tab shows the 3 px focus ring; no horizontal scroll on `/home` (loaded, after dismiss) and `/tutor` |

~~Not checked: the Tutor chat under reduced motion.~~ Checked in the review follow-up below.

### Review follow-up (2026-11-22)

Self-review of PR #61 found three gaps. Fixes:

- **Pending bubble lost its dim.** `motion` writes an inline `opacity` on the animated wrapper, which beat the wrapper's `opacity-70` class. The class now sits on the inner bubble (`TutorMessageBubble.tsx`).
- **AC2, strictly:** `PRESS_CLASS` and `LIFT_CLASS` still faded colour and shadow under reduced motion, although the Verification section says "nothing moves or fades". Both now add `motion-reduce:transition-none`.

Re-run with headless Chrome via DevTools Protocol, local test account, after the fixes:

| Pass | Result |
|---|---|
| **AC1 touch** (360 × 800, touch emulation, EN + KO) | `(hover: hover)` false, `(pointer: coarse)` true. A real tap gesture (`Input.synthesizeTapGesture`, 600 ms) on a quick link: `:active` with `scale 0.98` while held. After lifting the finger, `:hover` stays true (normal on touch) but there's no lift, shadow or scale, because Tailwind's `hover:` only applies under `(hover: hover)`. Nothing sticks. The tap fires `click` |
| **AC1 keyboard** (1280 × 800, EN + KO) | Real Tab key presses reach the quick link (43 Tabs) and a `PRESS_CLASS` button (55–56): `:focus-visible` with the 3 px ring (`box-shadow … 0 0 0 3px`, after the 150 ms transition). **Enter** on the link fires `click` (no `:active`; browsers don't set it for Enter on links). **Space** on the button: `:active` and `scale 0.98` while held, `click` on release |
| AC2 focus ring, reduced motion | The ring appears in the first frame (`transition-property: none`); with normal motion it fades in over 150 ms |
| **AC3 dashboard first load** (4× CPU, 360 × 800, `/home?fixture=1`, Vite **dev** build) | EN: median frame 17 ms, p95 33 ms, 5 gaps > 50 ms (longest 367 ms), CLS 0.028. KO: median 17, p95 33, 4 gaps > 50 ms (longest 167 ms), CLS 0. The long tasks (57–380 ms) are in the mount and data-load phase, before the count-ups and bar fills run, in unminified dev code. No visible jank in the animations themselves |
| **AC3 tutor send** (4× CPU, 360 × 800, real Gemini reply) | Median 17 ms, p95 17 ms, no long tasks, CLS 0.0002. The first run had one 317 ms gap with no long task; two re-runs had **no** gaps > 50 ms. The pending bubble shows at `opacity 0.7` while its wrapper fades in on its own, so the review fix holds |
| **AC2 tutor chat, reduced motion** | Send → no bubble or typing-indicator animation (wrapper `opacity 1`, no inline style), dots `motion-reduce:animate-none`, no frame gaps. Two things still run, both pre-existing and outside this task's final list: the send button's `disabled:opacity-50` fade (shadcn `Button` base `transition-all`) and its `Loader2 animate-spin`. Changing the shared `Button` base would affect every page; left for the team |

Found while testing (out of scope, not changed): the LLM Gateway's 10 s total budget (`TIMEOUT_MS`) is shorter than some measured Gemini latencies (fallback model up to 15 s on 2026-11-19), so a slow reply shows "tutor isn't available" even with quota left.
