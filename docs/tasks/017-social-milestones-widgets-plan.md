# Task 017 plan — Social stats and Milestones widgets (frontend)

Status: **agent-proposed; D1–D7 approved as recommended by the ticket owner, Davis Ryan, 2026-10-29.**

Task: [017-social-milestones-widgets.md](017-social-milestones-widgets.md) · Jira D6KELE-46

## What the code does today (findings)

1. **Both slots are placeholders.** `HomeDashboard.tsx` renders `WidgetPlaceholder` for "Social stats" (one column) and "Milestones" (`lg:col-span-2`), and passes `summary?.social` / `summary?.milestones` from the dev fixture.
2. **Types and fixtures exist** (`types.ts`, `dashboardFixture.ts`, D6KELE-10). The full fixture has 3 friends, 27 messages, 2 calls, partner Minji; 2 recent badges and 2 next (8/10, 42/100). The empty fixture has `mostActivePartner: null` and `{ recent: [], next: [] }`.
3. **The empty-state copy is ready** (`emptyStates.ts`, D6KELE-18). Social is empty when `friends === 0` (→ `/discover`). Milestones is empty when `recent` and `next` are both empty (→ `/games`).
4. **Backend shape (PR #19, D6KELE-44, not merged yet).** Tiers are `bronze | silver | gold | platinum`. Icons are emoji, or `null`. A brand-new user's `next` is **not** empty: it holds `Level 2 (1/2)` and `Level 5 (1/5)`, so in practice the Milestones empty state only shows when no badges are active. Recent badges may be empty while `next` has items.
5. **`callsAndMeetingsThisWeek` stays 0** until D6KELE-21 writes `UserDailyActivity.callsCompleted`. That is correct data, not a bug for this card.
6. **Shared pieces to reuse.** `UserAvatar` (`seed`, `profileImage`, falls back to a generated face when the photo fails to load; already used by PR #12 and PR #17). `components/ui/progress`, `badge`, `card`, `skeleton`. `/chat/:partnerId` takes a user id; `/games/profile` exists.
7. **`StatTile`** (label/value tile) is a private function inside `LearningStatsCard.tsx` (D6KELE-13, merged).
8. **No frontend test runner** (development.md → "Writing tests"), so display logic goes in plain `.ts` modules, as in `learningStats.ts` and `trends.ts`.
9. **Merge overlap.** PR #16 (Streak) and PR #17 (Up next) also edit `HomeDashboard.tsx`, but in different lines; at most a trivial conflict.

## Decisions (need your answer)

| # | Question | Options | Recommendation |
|---|---|---|---|
| D1 | Social card layout and the 3 numbers | **(a)** Reuse the Learning stats tile: move `StatTile` from `LearningStatsCard.tsx` into its own `StatTile.tsx` (no behavior change) and use it in both cards, so the two cards look the same. **(b)** Copy the tile markup into `SocialStatsCard` | **(a)**. It's one small move in a merged file, with no change to how Learning stats looks. Copying it would mean two tiles that drift apart |
| D2 | Social empty state vs. other data. The contract says empty when `friends === 0`, but a user with no accepted friends can still have messages and a most active partner (chats don't need a friendship) | **(a)** Follow the contract: `friends === 0` → empty state only. **(b)** Show the stats plus the "find a partner" prompt when there are messages | **(a)**. It's what the contract and D6KELE-18 say; changing it changes client-visible behavior and the copy table. I'll note the case in the PR |
| D3 | Tier display (theme tokens only, so no bronze/gold colors) | **(a)** A `Badge variant="outline"` with the translated tier: Bronze/브론즈, Silver/실버, Gold/골드, Platinum/플래티넘. An unknown tier is shown as sent. **(b)** Korean 동/은/금/플래티넘 | **(a)**. Game tiers in Korean apps are usually written as loanwords (브론즈, 실버…). Korean is a draft for Dr. Kim either way |
| D4 | Earned date format | **(a)** Short local date: "Oct 27" / "10월 27일" (year added when it isn't this year). **(b)** Relative: "2 days ago" / "2일 전" | **(a)**. It never goes stale while the page is open and matches the Trends labels. `<time dateTime>` keeps the full value |
| D5 | Recent is empty but next has items (the normal brand-new user, finding 4) | **(a)** Show only the "Next up" list, with a muted line "No badges yet. Keep going!" / "아직 받은 배지가 없어요. 계속 도전해 보세요!" where recent goes. **(b)** Hide the recent section silently | **(a)**. It tells the user why the left side is empty |
| D6 | Where the `/games/profile` link goes | **(a)** One "View all badges" / "모든 배지 보기" link in the card header. **(b)** Each badge row is a link | **(a)**. One clear target, no nested links, and fewer tab stops |
| D7 | Most active partner row | Avatar + name + a "Chat" / "채팅" button linking to `/chat/{id}`, under the label "Most active partner" / "가장 활발한 파트너". When `null`: the tiles still render, and the row reads "Chat with a friend to see who you talk to most" / "친구와 채팅하면 가장 많이 대화한 파트너가 표시돼요", with no avatar | As described. This is AC2 |

Other copy (my wording, open to change): title "Social stats / 소셜 통계" and "Milestones / 마일스톤" (the placeholder titles); tiles "Friends / 친구", "Messages this week / 이번 주 메시지", "Calls & meetings this week / 이번 주 통화 및 미팅"; section headings "Recent badges / 최근 배지" and "Next up / 다음 목표"; progress text "8 / 10".

Small implementation details (my call, listed for the report):

- Helpers in `dashboard/socialStats.ts` (`isSocialEmpty`) and `dashboard/milestones.ts` (`isMilestonesEmpty`, `badgeProgressPercent` clamped 0–100 with 0 when `goal ≤ 0`, `tierLabel`, `formatEarnedDate`). Numbers use the `formatNumber` that already exists.
- A `null` icon shows the lucide `Award` icon. An emoji icon is `aria-hidden`, since the name next to it is the label.
- Progress bars get `aria-label` "<badge name>: 8 of 10" / "<badge name>: 10개 중 8개".
- Milestones uses two columns (recent | next) when it spans 2 grid columns at `lg`, and stacks them below that. Skeletons match the final size of each card.
- Long names truncate (`min-w-0 truncate`), with the full name in `title`.

## Steps and tests

1. **Move `StatTile`** to `StatTile.tsx` (D1a) and import it in `LearningStatsCard.tsx`. Check: Learning stats looks the same (screenshot before/after).
2. **`SocialStatsCard.tsx` + `socialStats.ts`**: loading, empty, data, null partner.
3. **`MilestonesCard.tsx` + `milestones.ts`**: loading, empty, recent-only, next-only, both.
4. **Wire both into `HomeDashboard.tsx`** in place of the placeholders, with `loading={fixturesLoading}` as the other widgets use.
5. **Checks**
   - `npm run lint` and `npm run verify` in `GG/Frontend` (Docker `node:22`).
   - Helper checks: a throwaway script run with `tsx` (not committed) over the helpers: percent clamping (`progress > goal`, `goal 0`), tier labels, date format EN/KO, empty rules.
   - Browser (Playwright in Docker against Vite dev): EN and KO at 360 px and 1280 px, full and empty fixture, no horizontal scroll, links go to `/chat/{id}`, `/games/profile`, `/discover`, `/games`. Variants served by intercepting the fixture module in Playwright (nothing committed): `mostActivePartner: null` (AC2), a partner photo that 404s (no broken image), `icon: null`, recent empty, very long names, `progress > goal`.
   - Screenshots for the PR.

## Risks

- The data is fixture-only until D6KELE-24; real data shapes come from PR #19, which matches the contract.
- Small `HomeDashboard.tsx` conflicts with PR #16 / #17, whichever merges second.
- Korean copy needs Dr. Kim's review.

## Changes found while testing (2026-10-29)

- **`StatTile` gets an optional `className`** and its value wraps inside the tile (`overflow-wrap: anywhere`). In English, "Calls & meetings this week" takes three lines in a narrow tile, so the Social tiles and their skeletons are `min-h-[112px]` (no layout jump in either language). A 7-digit value overflowed the tile before the wrap was added. The Learning stats card renders pixel-identical to `main` (screenshots compared in EN and KO).
- **Korean tile label** "이번 주 통화·미팅" broke before the `·`, leaving a line that starts with it; it's now "이번 주 통화 및 미팅".
- **Skeleton row heights** match the loaded rows (recent 46 px, next 40 px), so the Milestones card keeps its height when data arrives.

## Changes from review (2026-10-30)

- **Most active partner is a current friend.** The Chat button linked to `/chat/{id}`, but `Chat.tsx` only opens chats with friends, so a partner who had been unfriended in the last 30 days led to "Partner not found". `socialStatsService.findMostActivePartner` now only counts partners with an accepted `FriendRequest` (the source of truth, `docs/data-model.md`); with none, the card shows its "no partner" hint. This reverses task 015's D4 (option b). Decided in the PR #21 review. Contract (`features/home-dashboard.md`) and `types.ts` updated; DB test added.
