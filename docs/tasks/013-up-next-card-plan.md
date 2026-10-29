# Task 013 plan — "Up next" card: upcoming meetings and pending requests (frontend)

Status: **agent-proposed; D1, D2, D4 approved as recommended and D3 decided as (b) by the ticket owner, Brock Stoller, 2026-10-28. Implemented; PR #17 review changes applied 2026-10-29.**

Task: Jira **D6KELE-14** "Build upcoming conversations section - Frontend" (Epic D6KELE-4, Sprint 1). No `docs/tasks/013-*.md` task file; the scope is the ticket plus [features/home-dashboard.md](../features/home-dashboard.md) → "Integration contract (Sprint 1)". Backend is D6KELE-23 ([task 007](007-upcoming-conversations-plan.md)); inline Accept/Decline is D6KELE-51.

Branch: `task/013-up-next-card`. (007 is the backend plan for this section; origin has task branches up to 012, so 013 is the next free number. Re-check with `git ls-remote --heads origin 'task/*'` before pushing.)

## What the code does today (findings)

1. **Slot exists, widget doesn't.** `HomeDashboard.tsx` renders `WidgetPlaceholder title="Up next"` with `data={summary?.upcoming}` and a comment naming `UpNextCard (D6KELE-14): data, loading, onChanged`. `dashboard/types.ts` already has `Upcoming` and `PendingItem` copied from the contract, and `dashboardFixture.ts` has two meetings (one ~soon, one in 3 days) and three pending items. `emptyDashboardFixture.upcoming` is the empty shape.
2. **Shared pieces are on `main`:** `DashboardEmptyState` and `useEmptyStateCopy().upcoming` (message "No upcoming calls. Schedule one with a partner", action → `/schedule`), plus `LearningStatsCard.tsx` as the pattern to match (Card/CardHeader/CardTitle, `Skeleton`, wrapper `grid min-w-0` in the layout).
3. **Routes exist:** `/call/:meetingId` (`AgoraCall`), `/schedule`, `/partners`, `/games` (`routes.tsx:40-45`). Challenges and team invites both go to `/games` per the ticket.
4. **`UserAvatar`** takes `{ seed, name, profileImage, size }`. Passing `seed = partner.id`, `name = firstName`, `profileImage = photo` uses only the three allowed `PublicUser` fields (no `nativeLanguage`, so the face is the ASCII default).
5. **Time zone gap.** `startsAt` is ISO-8601 *with the viewer's profile-time-zone offset* (contract: "Meeting times"). `Intl.DateTimeFormat` formats an instant in the **browser's** zone unless `timeZone` is given, and it can't take a fixed offset like `+09:00`. The AC says times show "in the fixture's offset", so this needs a deliberate choice (D1).
6. **Only the dates in `startsAt`/`endsAt` and `now` matter for Join.** Whether the Join window is open changes as time passes; a card left open on the dashboard must update without a refetch (D2).
7. **No frontend test runner** (development.md → "Writing tests"). Logic goes in a plain `.ts` module so it can be tested once Vitest is added.
8. Unrelated, not fixed: `HomeDashboard.tsx` keeps `onChanged` unwired until D6KELE-24 provides `refetch`.

## Decisions

| # | Question | Options | Recommendation |
|---|---|---|---|
| D1 | Which zone do meeting times display in? | (a) The offset inside `startsAt` (the profile time zone): read the wall-clock fields from the string, format them with `Intl.DateTimeFormat(…, { timeZone: 'UTC' })` on the shifted instant. "Today/Tomorrow" compares dates in that same offset. (b) The browser's zone (plain `new Date(startsAt)`). | **(a)**: matches the AC ("in the fixture's offset") and the contract (the slot is wall-clock in the profile zone). The two differ only when the browser zone ≠ profile zone, which is when (b) would show a time the user didn't schedule. Cost: a small offset parser in the helper module |
| D2 | How does Join appear/disappear while the page is open? | (a) The card keeps `now` in state and ticks every 30 s (single `setInterval`, cleared on unmount). (b) Compute once per render. | **(a)**: the AC "5 minutes away shows Join" would otherwise only update on refetch. No backend state, no extra request. The helper takes `now` as an argument so it's testable |
| D3 | What do pending items show for `detail`? | (a) Team name for team invites; challenges would show nothing (the raw `gameType` is a code like `term-matching` or `vocab`, not user-facing). (b) Show `detail` as-is for both. (c) A small gameType → EN/KO label map with raw fallback. | **(b)**, decided 2026-10-28: show it as-is, polish later. (a) was recommended: it never shows an untranslated code and invents no game-name copy. (c) is a one-file follow-up once the team lists the game types |
| D4 | Is a pending item row linked? | (a) Read-only, no link; the count rows above it link. (b) Link each row to the same route as its count row. | **(b)**: costs nothing, and D6KELE-51 puts its buttons in a fixed slot at the row's right edge (a link wrapping buttons is invalid HTML, so the link covers the left part only) |

Small implementation details (my call, for the report): icons from `lucide-react` (`CalendarClock` for the empty state, `ChevronRight` on linked rows; the pending rows have no icons); `Intl.DateTimeFormat` locale `en-US` / `ko-KR` from `useLanguage().language`; Today/Tomorrow labels via `t()`; the 10-minute window is a named constant `JOIN_LEAD_MS`.

## Files

| File | Change |
|---|---|
| `GG/Frontend/src/app/components/dashboard/upNext.ts` | **New.** Pure helpers, no React: `parseOffsetMinutes(iso)`, `dayKind(startsAt, now)` → `'today' \| 'tomorrow' \| 'other'`, `formatMeetingTime(startsAt, language)`, `formatMeetingDate(startsAt, language)`, `isJoinable(startsAt, endsAt, now)` (`start − 10 min ≤ now < end`), `pendingRows(pending)` (non-zero counts only, in the ticket's order), `isUpNextEmpty(data)` |
| `GG/Frontend/src/app/components/dashboard/UpNextCard.tsx` | **New.** Props `{ data?: Upcoming; loading?: boolean; onChanged?: () => void }` (contract). Card titled "Up next / 다음 일정". States: loading → skeleton with the final layout; `!data \|\| isUpNextEmpty` → `DashboardEmptyState` with `copy.upcoming`; else data. `onChanged` is accepted and unused (D6KELE-51 calls it) |
| `GG/Frontend/src/app/components/dashboard/HomeDashboard.tsx` | **Edit.** Replace the "Up next" placeholder with `<UpNextCard data={summary?.upcoming} loading={fixturesLoading} />` in the same full-width grid slot (wrapper `grid min-w-0 grid-cols-[minmax(0,1fr)]` plus `FULL_ROW`, as the learning card does) |

No API, schema or route changes. **Scope change (PR #17 review, 2026-10-29):** the review asked for one backend fix in this PR so Join works until `endsAt` with real data. `nextOccurrence` (`meetingSchedule.js`) now keeps an occurrence until its end (loop starts at offset -1; skips only when `end <= now`), with tests in `meetingSchedule.test.js` and `upcomingService.test.js`, and the "Meeting times" line in `home-dashboard.md` reworded. This supersedes task 007 Q1 (A). `meetingSoon` is unaffected (it filters `ms >= 0`). The D6KELE-23 owner must be told. `types.ts` and the fixtures are used as they are.

## Layout of the data state

- **Meetings (≤ 5, defensively `slice(0, 5)`).** Row: `UserAvatar size="sm"`, first name, day label ("Today" / "Tomorrow" / weekday + date) and time ("3:00 PM" / "오후 3:00"), topic on a second line if present (truncated, `min-w-0`). Right side: a `Button` "Join" → `/call/{id}` when `isJoinable`, otherwise the whole row is a `Link` to `/schedule`. Rows never overflow at 360 px (the name/topic block is `min-w-0 truncate`; Join is `shrink-0`).
- **Pending summary.** One row per non-zero count: "Friend requests: N" → `/partners`, "Challenges: N" → `/games`, "Team invites: N" → `/games`, "Call invites: N" with no link (count only). Counts of 0 render nothing. Plural-safe wording that works for 1 (e.g. "Friend requests: 1") so no English/Korean plural rules are needed.
- **Pending items (read-only, ≤ 10).** Row: `UserAvatar`, first name, a short sentence per `type` ("sent you a friend request" / "challenged you · {gameType}" / "invited you to {team}"), then an empty `div` (`data-slot="item-actions"`, `shrink-0`) at the right edge, sized for two buttons; D6KELE-51 fills it. Rows link per D4.
- The section is hidden when there are no items; the card shows meetings, the pending block, or both.

Bilingual strings are all via `t('English', '한국어')`; Korean drafts will be listed in the PR for Dr. Kim (review addition: `{name}님과 통화 참여` for the Join link's aria-label).

## Steps

1. `upNext.ts` helpers. Check: `npm run lint`, `npm run typecheck`. Hand-checked cases (listed in the PR as the future test list): `isJoinable` at −11 min (no), −10 min (yes), +30 min after start (yes), at `endsAt` (no); `parseOffsetMinutes('…+09:00')`, `'…-05:00'`, `'…Z'`; `dayKind` across midnight in the string's offset; `pendingRows` omits zeros and puts call invites last without a route.
2. `UpNextCard.tsx` with all states, then swap into `HomeDashboard.tsx`. Check with the dev fixture and a local, uncommitted edit of meeting times: a meeting 5 min away → Join; 2 h away → no Join; a meeting in progress → Join; ended → not listed by the backend, but a row past `endsAt` falls back to `/schedule`.
3. Verification and report.

## Tests and verification

- No unit tests: the frontend has no runner yet (development.md). The helpers are pure and take `now` so they can be tested when one is added.
- `cd GG/Frontend && npm run lint` (must pass) and `npm run verify` (build + typecheck, no new errors).
- Browser: dev server, `/home`, English and Korean at 360 px with no horizontal scroll: full fixture, empty fixture (toggle), loading skeleton, a meeting 5 min away, meeting 2 h away, only-pending (no meetings), only-meetings (all counts 0), and one count of 1 vs several.
- Real data can only be checked after D6KELE-24 (frontend wiring) and D6KELE-23 (backend, already implemented on `task/007-upcoming-conversations`).

## Risks

- **Merge order with D6KELE-51.** It edits `UpNextCard.tsx`. The reserved `item-actions` slot and the unused `onChanged` prop keep that change additive. Tell its owner once this merges.
- **Skeleton vs data height.** The data height varies with the number of rows; the skeleton shows one meeting row, a summary row and two item rows. Small layout shift is accepted; the empty state reuses `DashboardEmptyState`'s `min-h-40`.
- **Review changes (2026-10-29):** `parseOffsetMinutes` returns NaN when there is no offset (so display and Join window can't disagree); loading skeleton text column gets `min-w-0`; Join links get a per-partner `aria-label`; meeting name and detail lines get `title`.
- **Korean strings** are drafts until Dr. Kim reviews them (ui-spec.md).
