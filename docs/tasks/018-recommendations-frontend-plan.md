# Task 018 plan — Recommendation cards (frontend)

Status: **agent-proposed; D1–D7 approved as recommended in the PR #22 review, 2026-10-30, with the changes listed at the end.**

Task: [018-recommendations-frontend.md](018-recommendations-frontend.md) · Jira D6KELE-48

## What the code does today (findings)

1. **The slot is a placeholder.** `HomeDashboard.tsx` renders `WidgetPlaceholder` "For you / 추천" (`FULL_ROW`) and passes `summary?.recommendations` from the dev fixture. It has no `onDismiss` yet.
2. **Types exist** (`dashboard/types.ts`: `Recommendation`, `RecommendationReason`), identical to the contract.
3. **The fixture has 4 cards** (`meetingSoon`, `sayHi`, `badgeClose`, `questActive`). The other 5 reasons are missing. The contract caps a response at 5 cards, so the main fixture can't hold all 9.
4. **The empty state is ready** (`emptyStates.ts`, D6KELE-18): `recommendations` → "You're all caught up. Try a quick game" → `/games`.
5. **Routes** exist: `/schedule`, `/games`, `/discover`, `/chat/:partnerId`. `/tutor` does not (the card is off while `dashboard.tutorEnabled` is false).
6. **Other cards** (`StreakCard`) use `Card` / `CardHeader` / `Skeleton` and `DashboardEmptyState`. They hide the section title in the card; the widgets get no `className`, so the wrapper `grid min-w-0 grid-cols-[minmax(0,1fr)]` in `HomeDashboard` prevents overflow.
7. **No frontend test runner**, so display logic goes in a plain `.ts` module (`recommendations.ts`), as with `streak.ts` and `trends.ts`.
8. **Merge overlap.** PRs #16 / #17 also edit `HomeDashboard.tsx`, in other lines.

## Decisions (need your answer)

| # | Question | Options | Recommendation |
|---|---|---|---|
| D1 | Layout at 360 px | **(a)** Stack: 1 column on mobile, 2 at `sm`, 3 at `lg` (grid). **(b)** Horizontal scroll strip inside the section | **(a)**. With 1–2 cards a grid has no gaps and no inner scroller to discover; 5 cards stacked at 360 px is a long page, but cards are compact (one line of text + button) |
| D2 | Who hides a dismissed card | **(a)** `RecommendationsSection` keeps a local hidden-key set, hides on tap, and restores the card (with a toast-free quiet fallback) if `onDismiss` rejects. **(b)** Only the parent hook removes it | **(a)**. The contract says "removed at once", and the hook (D6KELE-24) isn't there yet. If D6KELE-24 also removes it optimistically, nothing conflicts |
| D3 | When to show the empty state | **(a)** When no *renderable* card is left (`[]`, all unknown reasons, or all dismissed). **(b)** Only for `[]` | **(a)**. A heading with nothing under it is worse. Dismissing the last card then shows "You're all caught up" |
| D4 | Fixture for all 9 reasons | **(a)** Keep `dashboardFixture.recommendations` ≤ 5 (contract) and export `allRecommendationsFixture` (all 9 + edge cases: `findPartner` with `params: {}`, `badgeClose` with `criteriaType: ''`, `hours: 1`, unknown `reasonKey`). A dev-only switch "All card types" in the existing dev toolbar shows it. **(b)** Put all 9 in the main fixture | **(a)**. (b) breaks the 0–5 contract and the layout other tickets are checked against. The dev switch is removed when D6KELE-24 lands, like the empty-data switch |
| D5 | `weakPronunciation` copy. `score` is the drill *completion* %, not accuracy, until drills store a real score (contract, task 005 review) | **(a)** "You completed {score}% of your recent pronunciation drills. Try another" / "최근 발음 연습을 {score}% 완료했어요. 한 번 더 해 볼까요?" **(b)** "Your pronunciation score is {score}" | **(a)**. (b) claims accuracy we don't measure |
| D6 | `badgeClose` can be a filler under 60 %, so no "almost there" | `"{remaining} more {activity} to earn {badge}"` with singular/plural nouns per `criteriaType` (8 types, see below). Unknown or `''` → `"{remaining} more to earn {badge}"` | As described. KO puts the count after the noun: "{badge} 배지까지 {activity} {remaining}회 남았어요" |
| D7 | `findPartner` copy (no name, may appear for users with friends) | "Find a language partner" ("another" is dropped: the text can't tell which case) | Recommend plain "Find a language partner" / "언어 파트너를 찾아보세요", button "Discover partners" / "파트너 찾기" |

## Copy (EN / KO draft for Dr. Kim)

| reasonKey | Text | Button |
|---|---|---|
| meetingSoon | Your call with {name} is in {hours} hours (`hours = 1` → "in 1 hour") / {name}님과의 통화가 {hours}시간 후에 있어요 | Open schedule / 일정 열기 |
| streakAtRisk | Practice today to keep your {days}-day streak / 오늘 연습하고 {days}일 연속 기록을 이어가세요 | Play a game / 게임하기 |
| sayHi | Say hi to {name} / {name}님에게 인사해 보세요 | Open chat / 채팅 열기 |
| tryTutor | Practice with the AI Tutor / AI 튜터와 연습해 보세요 | Start / 시작하기 |
| findPartner | Find a language partner / 언어 파트너를 찾아보세요 | Discover partners / 파트너 찾기 |
| badgeClose | {remaining} more {activity} to earn {badge} / {badge} 배지까지 {activity + count} 남았어요 (counter per activity, see below) | Play a game / 게임하기 |
| weakPronunciation | (D5) | Practice / 연습하기 |
| questActive | {quest}: {progress} of {goal} done / {quest}: {goal}개 중 {progress}개 완료 | See quest / 퀘스트 보기 |
| playGameToday | Play a game today / 오늘 게임 한 판 해 보세요 | Play a game / 게임하기 |

Activity nouns (`criteriaType` → EN singular/plural, KO): `games_played` game/games · 게임; `term_matching_played` Term Matching game/games · 용어 매칭; `grammar_quiz_played` Grammar Quiz/Quizzes · 문법 퀴즈; `pronunciation_played` Pronunciation Drill/Drills · 발음 연습; `perfect_score` perfect score/scores · 만점; `level_reached` level/levels · 레벨; `friends_count` friend/friends · 친구; `quests_completed` quest/quests · 퀘스트. Quest titles are English from the DB and are shown as sent.

## Implementation details (my call, listed for the report)

- `dashboard/recommendations.ts`: pure `buildCardCopy(rec, t)` returning `{ text, buttonLabel } | null` (null = unknown reason, skipped), `visibleRecommendations(data, hiddenKeys)`, the noun table. No React.
- `dashboard/RecommendationsSection.tsx`: heading "For you / 추천" in a `Card` like the other widgets; each recommendation is a small card (`components/ui/card`, `button`) with a lucide icon per reason, text (`break-keep`, `min-w-0`), a primary `Button size="sm"` calling `navigate(action.route)` (`useNavigate`), and a ghost icon `X` button with `aria-label` "Dismiss" / "닫기" plus the card text.
- Skeleton: 3 card-shaped skeletons at the final card height, so the section doesn't jump.
- Empty state: `DashboardEmptyState` with `useEmptyStateCopy().recommendations`.
- `HomeDashboard.tsx`: replace the placeholder with the section inside the same `FULL_ROW` wrapper; `loading={fixturesLoading}`; dev-only `onDismiss` resolves immediately (D6KELE-24 passes the real call).
- `types.ts` and the contract stay unchanged; no API, DB or backend change. `encodeURIComponent` is D6KELE-24's.

## Steps and tests

1. **Fixture** (`allRecommendationsFixture`, D4) and the dev switch.
2. **`recommendations.ts`** copy and helpers.
3. **`RecommendationsSection.tsx`**: loading, empty, data, dismiss (success and rejection), unknown reason.
4. **Wire into `HomeDashboard.tsx`.**
5. **Checks**
   - `npm run lint` and `npm run verify` in `GG/Frontend`.
   - Helper checks: throwaway `tsx` script (not committed) over `buildCardCopy` for all 9 reasons × EN/KO, `hours` 1 vs 3, `remaining` 1 vs 2, every `criteriaType`, unknown and `''`, `params: {}`, unknown reason → null.
   - Browser (Playwright against Vite dev): EN and KO at 360 px and 1280 px; full, empty, all-types fixtures; 1 and 2 cards (no gaps); no horizontal scroll; each button lands on its route; dismiss removes the card at once and the last dismiss shows the empty state; long name / long quest title wrap without overflow. Screenshots for the PR.
   - Backend untouched, so no `npm run verify` there.

## Risks

- Data is fixture-only until D6KELE-24; the real dismiss call and key encoding are theirs. I'll tell that owner the component passes the raw key.
- Korean copy (esp. the activity nouns) needs Dr. Kim's review; the PR lists it.
- Small `HomeDashboard.tsx` conflicts with PR #16 / #17.

## Changes from review (2026-10-30)

- **Korean counters for `badgeClose`.** Every activity used 회 ("times"), which is wrong for friends, levels and quests. Each noun now has its own: 게임 / 용어 매칭 / 문법 퀴즈 / 발음 연습 / 만점 **N회**, 친구 **N명**, **N레벨**, 퀘스트 **N개**.
- **`questActive` Korean** has counters: "{quest}: {goal}개 중 {progress}개 완료".
- **`weakPronunciation` English** ends "Try another drill."
- **1 or 2 cards fill the row (AC3).** D1's grid always had 3 columns at `lg`, so 1 card left two empty columns. The grid now has no more columns than cards: 1 card → 1 column, 2 → 2 from `sm`, 3+ → 2 at `sm` and 3 at `lg`. The skeleton keeps the 3-column layout.
- **A failed dismiss shows a toast** (sonner, as elsewhere in the app) when the card comes back: "Couldn't dismiss the card. Try again later." / "카드를 닫지 못했어요. 잠시 후 다시 시도해 주세요." Draft copy for Dr. Kim.
