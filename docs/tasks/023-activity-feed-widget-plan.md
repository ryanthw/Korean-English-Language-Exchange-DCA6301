# Task 023 plan — Activity feed widget (frontend)

Status: **approved by the ticket owner (Daniel Lim), 2026-10-31: all recommendations (D1–D7) as written.** Implemented on `task/023-activity-feed-widget`.

Task: [023-activity-feed-widget.md](023-activity-feed-widget.md) · Jira D6KELE-50

## What the code does today (findings)

1. **The slot is a placeholder.** `HomeDashboard.tsx` renders `WidgetPlaceholder` "Activity / 활동" (`FULL_ROW`) with `summary?.activity` from the dev fixture. It has no `onMarkRead` yet.
2. **Types exist** (`dashboard/types.ts`: `ActivityItem`, `ActivityEventType`), identical to the contract.
3. **The fixture has 6 of the 8 types.** `meeting` and `quest_completed` are missing. Its challenge preview is `'Term Matching'`, but the backend sends the `gameType` key (`term-matching`, as in `PendingItem.detail`). PR #26 already changes that one line, so this branch makes the same change (no conflict when both merge).
4. **The empty state is ready** (`emptyStates.ts`): `activity` → "Nothing new yet. Say hi to a partner" → `/partners`.
5. **Routes exist:** `/chat/:partnerId`, `/postcards`, `/partners`, `/games`, `/schedule`.
6. **Patterns to reuse:** `UpNextCard` (rows with `UserAvatar`, `Link`, `Card`/`Skeleton`, `DashboardEmptyState`); `RecommendationsSection` (local optimistic state with a sonner toast on failure, task 018); pure display helpers in a `.ts` module (`upNext.ts`, `recommendations.ts`), since there's no frontend test runner. `upNext.ts` has `locale(language)`.
7. **No relative-time helper to reuse.** `PostcardHub.relativeTime` is English-only ("5m ago") and private. `Intl.RelativeTimeFormat` gives both languages ("20 minutes ago" / "20분 전") with no library.
8. **Data wiring is D6KELE-24's** (contract → Frontend rules): widgets never fetch, and `dashboardApi.markActivityRead(ids)` is theirs. Until then the dashboard passes a local `onMarkRead` that resolves at once, like `onDismiss` today.

## Decisions

| # | Question | Options | Recommendation |
|---|---|---|---|
| D1 | Branch base | (a) `main`, using the fixture only. (b) Stack on `task/022-activity-feed` | **(a)**: widgets don't fetch (finding 8), so the backend isn't needed; the PR stays reviewable on its own |
| D2 | Who dims a clicked item | (a) `ActivityFeed` keeps a local set of ids marked read: dims at once, calls `onMarkRead`, and on rejection un-dims them and shows a toast. (b) Only the parent (D6KELE-24) updates `isRead` | **(a)**: the contract says items dim at once, and D6KELE-24 isn't there yet. Same pattern as task 018's dismiss. If D6KELE-24 also updates the data, nothing conflicts |
| D3 | Click a row | (a) The whole row is a link: marks it read (if unread) and navigates right away, without waiting for the request. (b) Wait for `onMarkRead`, then navigate | **(a)**: no delay on a tap; the request still goes out. A failure shows the toast on the next page (sonner is global) |
| D4 | Where the preview shows | (a) A second line for `message`, `postcard`, `meeting` (free text); folded into the sentence for the others (challenge game, team name, badge name, quest title). (b) Always a second line | **(a)**: "Soyeon challenged you to Term Matching" reads better than a sentence plus a "term-matching" line. Empty previews show no second line |
| D5 | Challenge game names | (a) Map the 3 `gameType` keys to names: Term Matching / 용어 매칭, Grammar Quiz / 문법 퀴즈, Pronunciation Drill / 발음 연습; an unknown key is shown as sent. (b) Show the key | **(a)**: the key isn't user copy. Same Korean names as task 018's activity nouns |
| D6 | A user event with no actor (account deleted: `actorId` is SET NULL) | (a) "Someone" / "누군가" with a generic avatar; `message` then goes to `/partners` (no chat id). (b) Hide the row | **(a)**: the event still happened; hiding it would leave gaps in what the user remembers |
| D7 | Unknown `type` (a newer backend) | (a) Skip the row (forward compatible, like task 018). (b) A generic "New activity" row | **(a)** |

## Copy (EN / KO draft for Dr. Kim)

`{name}` is bold. Times are relative: "just now" / "방금" under a minute, then `Intl.RelativeTimeFormat` with `numeric: 'auto'` ("20 minutes ago", "yesterday", "3 days ago" / "20분 전", "어제", "3일 전").

| type | Sentence | Opens |
|---|---|---|
| `message` | {name} sent you a message / {name}님이 메시지를 보냈어요 | `/chat/{actor.id}` |
| `postcard` | {name} sent you a postcard / {name}님이 엽서를 보냈어요 | `/postcards` |
| `friend_request` | {name} sent you a friend request / {name}님이 친구 요청을 보냈어요 | `/partners` |
| `challenge` | {name} challenged you to {game} / {name}님이 {game} 도전을 보냈어요 (no game: {name} challenged you / {name}님이 도전을 보냈어요) | `/games` |
| `team_invite` | {name} invited you to {team} / {name}님이 {team} 팀에 초대했어요 (no team: …to a team / 팀에 초대했어요) | `/games` |
| `badge_earned` | You earned the {badge} badge / {badge} 배지를 받았어요 | `/games` |
| `meeting` | {name} scheduled a call with you / {name}님이 통화 일정을 잡았어요 | `/schedule` |
| `quest_completed` | You completed the quest "{quest}" / "{quest}" 퀘스트를 완료했어요 | `/games` |

Other strings: title "Activity" / "활동"; "Mark all as read" / "모두 읽음으로 표시"; toast "Couldn't mark as read. Try again later." / "읽음으로 표시하지 못했어요. 잠시 후 다시 시도해 주세요."; screen-reader "Unread" / "읽지 않음". Badge, quest and team names come from the DB in English and are shown as sent.

## Implementation details (my call, listed for the report)

- `dashboard/activityFeed.ts` (pure, no React): `activityRoute(item)`, `activitySentence(item, t)` → `{ before, name, after } | null` (so `{name}` can be bold; null = unknown type), `showsPreview(type)`, `gameName(key, t)`, `formatRelativeTime(iso, now, language)`, `unreadIds(items, readIds)`.
- `dashboard/ActivityFeed.tsx`: `Card` titled "Activity / 활동" with a ghost "Mark all as read" `Button size="sm"` in the header (hidden when nothing is unread). A `ul` of up to 20 rows; each row is a `Link`: `UserAvatar` (actor) or a round icon for system events (lucide `Award` for badges, `Trophy` for quests), sentence (`break-words`, `min-w-0`), optional preview (one line, `truncate`, in quotes for messages and postcards), relative time. Unread rows have a small primary-color dot and an `sr-only` "Unread"; read rows are `opacity-60`. Relative times refresh every minute.
- Skeleton: 4 rows at the final row height. Empty state: `DashboardEmptyState` with `useEmptyStateCopy().activity` when `data` is `[]` or nothing renderable is left.
- `HomeDashboard.tsx`: replace the placeholder with `ActivityFeed` in the same `FULL_ROW` wrapper, `loading={fixturesLoading}`, dev-only `onMarkRead={() => Promise.resolve()}` (D6KELE-24 passes `dashboardApi.markActivityRead`).
- Fixture: add one `meeting` (topic "Small talk") and one `quest_completed` ("Daily Practice") item, and set the challenge preview to `term-matching`.
- No type, contract, API, backend or DB change.

## Steps and tests

1. Fixture (8 types) and `activityFeed.ts`.
2. `ActivityFeed.tsx`: loading, empty, data, click (dims + navigates), mark all, rejection (un-dims + toast), unknown type and no-actor rows.
3. Wire into `HomeDashboard.tsx`.
4. Checks:
   - `npm run lint` and `npm run verify` in `GG/Frontend`.
   - Helper checks: a throwaway `tsx` script (not committed) over `activitySentence` / `activityRoute` for all 8 types × EN/KO, no actor, empty previews, unknown game key, unknown type → null; `formatRelativeTime` at 30 s, 20 min, 5 h, 1 day, 3 days in both languages.
   - Browser (Vite dev): EN and KO at 360 px and 1280 px; full and empty fixtures; no horizontal scroll; each row lands on its route and is dimmed when I come back; "Mark all as read" dims every row and hides itself; a long preview truncates without overflow. Screenshots for the PR.

## Risks

- Data is fixture-only until D6KELE-24; I'll tell that owner the component calls `onMarkRead(ids)` with unread ids only (≤ 20, inside the endpoint's 1–50 limit).
- Korean copy needs Dr. Kim's review; the PR lists it.
- `HomeDashboard.tsx` may conflict with D6KELE-17 (Quick links, the next placeholder) — different lines.

## Changes during implementation

- **Helper module is `dashboard/activity.ts`**, not `activityFeed.ts`: on Windows and macOS `activityFeed.ts` and `ActivityFeed.tsx` are the same name, so `import './ActivityFeed'` resolved to the helpers and the build failed (the contract's warning about case-only names). Same pairing as `upNext.ts` / `UpNextCard.tsx`.
- **Korean sentences use `break-keep`** (as the other widgets do): at 360 px, lines broke inside words ("잡았어 / 요"). `break-words` stays, so a long name still wraps.
- **Header button** uses the kit's `CardAction` slot.
