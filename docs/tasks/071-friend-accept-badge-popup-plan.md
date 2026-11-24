# Plan — Task 071: badge pop-up after accepting a friend request (D6KELE-76)

Status: **agent-proposed; approved by the ticket owner, Davis Ryan, 2026-11-24, with D1–D4 as recommended.**

## Findings

1. `acceptFriendRequest` (`GG/Backend/src/controller/APIController.js:808`) commits the accept, then calls `awardFriendsBadges([requesterId, recipientId])` and returns `200 { message: 'Friend request accepted' }`.
2. `awardFriendsBadges` → `awardBadgesSafely(userIds, award)` (`milestoneService.js:152–173`) runs `checkAndAwardBadges(userId, { criteriaTypes: ['friends_count'] })` for each user in parallel, swallows and logs errors, and **returns nothing**. `checkAndAwardBadges` already returns the new badges as `{ id, name, description, icon, tier, category }`, the same objects the game endpoints send as `newBadges`.
3. The route is `router.put('/friendRequests/:requestId/accept', self('body.userId'), …)` (`route/api.js:111`). `self()` checks that `body.userId` is the session user, and the controller checks that this user is the recipient. So the accepting user is always `request.recipientId`.
4. Frontend callers of `acceptFriendRequest` (`src/api/friendsApi.ts:91`, typed `{ message?: string }`):
   - `MyPartners.tsx:170` `handleAccept` → success toast, reload.
   - `dashboard/useUpNextActions.ts` `run()` → returns a boolean, then a success toast. Used by `UpNextCard.tsx`.
   No other callers.
5. The "pop-up" in `Games.tsx:1996–2024` is not a reusable component: it's a card inline on the game results screen, styled with hard-coded colors (`bg-blue-50`, `text-neutral-*`). There's no shared badge pop-up to reuse.
6. `docs/api.md` doesn't document the friend-request endpoints at all.
7. `test/friendAcceptBadges.http.test.js` asserts the body is exactly `{ message: 'Friend request accepted' }` in two tests; these change with this ticket.

## Decisions

| # | Question | Options | Recommendation |
|---|---|---|---|
| D1 | Shape of the new field | (a) `{ message, newBadges: Badge[] }`, always present (`[]` when none), `Badge` = the game endpoints' shape `{ id, name, description, icon, tier, category }`. (b) Only add `newBadges` when non-empty | **(a)**. Same shape as games, as the ticket asks. Always present is easier to type and test. Additive, so existing callers keep working |
| D2 | What the pop-up is | (a) A new shared `NewBadgesDialog` (`components/badges/NewBadgesDialog.tsx`) built on `components/ui/dialog` (Radix: focus trap, Esc, `aria`), showing the same content as the Games card (icon, name, description) with theme tokens; used by MyPartners and the dashboard. (b) A `sonner` toast per badge, no dialog. (c) Extract the Games card and reuse it inline | **(a)**. A real dialog is what "pop-up" means, handles accessibility for free, and is one component for both callers. (b) is easy to miss and fails AC3's "lists each badge" for several badges. (c) has no space to sit inline on either page. Games keeps its own card (out of scope; could adopt the dialog later) |
| D3 | The requester, who isn't on the page when the request is accepted | (a) The activity feed is enough: they already get a `badge_earned` event (task 037). No change. (b) Show a pop-up on their next visit, which needs a "seen" flag per `UserBadge` (migration + endpoint + client check) | **(a)**. (b) is a schema and API change for a rare case, and the activity feed already tells them. If the team wants (b), it should be its own ticket |
| D4 | Where the success toast goes when a badge is earned | (a) Keep the "Request accepted" toast and also open the dialog. (b) Replace the toast with the dialog | **(a)**. The toast confirms the accept in every case; the dialog is the extra celebration. Avoids two code paths |

## Implementation (after approval)

### Step 1 — Backend: return the accepting user's new badges

- `GG/Backend/src/Service/milestoneService.js`
  - `awardBadgesSafely(userIds, award)` returns a `Map<userId, Badge[]>`: the `award` result for each user, or `[]` when it threw (still logged, never thrown). Existing callers ignore the return value, so they're unaffected (grep shows `awardFriendsBadges` is the only caller).
  - `awardFriendsBadges` returns that map.
- `GG/Backend/src/controller/APIController.js` `acceptFriendRequest`:
  ```js
  const awarded = await awardFriendsBadges([request.requesterId, request.recipientId]);
  return res.status(200).json({
    message: 'Friend request accepted',
    newBadges: awarded.get(Number(request.recipientId)) ?? [],
  });
  ```
  The requester's badges are never sent (they belong to another user).
- `docs/api.md`: a short section "Changed endpoint — Accept friend request (task 071)" with the response, the `Badge` shape, "accepting user only", and "`[]` on a badge failure".

**Tests (same commit):**
- `test/friendAcceptBadges.http.test.js`:
  - first test: `newBadges` is `[Social Butterfly]` with the full badge shape, even though the requester earned it too (only the accepter's badges are listed);
  - "already holds" test: the accepter (`newcomer`) gets `[Social Butterfly]`; a new case where the **accepter** already holds the badge gets `[]`;
  - failure test: the body is `{ message, newBadges: [] }`.
- `test/milestoneService.test.js` (already tests `awardBadgesSafely`): it returns each user's result, and `[]` for a user whose `award` throws.

### Step 2 — Frontend: the dialog and its two callers

- `src/api/friendsApi.ts`: `export type EarnedBadge = { id: number; name: string; description?: string | null; icon?: string | null; tier?: string | null; category?: string | null }`; `acceptFriendRequest` returns `Promise<{ message?: string; newBadges?: EarnedBadge[] }>` (optional, so an older backend still type-checks at runtime).
- New `src/app/components/badges/NewBadgesDialog.tsx`:
  - props `{ badges: EarnedBadge[]; open: boolean; onOpenChange(open): void }`;
  - `Dialog` with title "New badge unlocked!" / "새 배지 획득!" (plural form for 2+: "New badges unlocked!" / "새 배지를 획득했어요!"), one row per badge (icon or 🏅 fallback, name, description), a "Nice!" / "좋아요!" close button;
  - theme tokens only, fits at 360 px, respects reduced motion (the dialog's default animation only).
- `MyPartners.tsx` `handleAccept`: keep the toast and reload; if `res.newBadges?.length`, set state and render `<NewBadgesDialog>`.
- `dashboard/useUpNextActions.ts`: `run()` returns `{ ok: boolean; newBadges: EarnedBadge[] }` for friend requests (other types: `newBadges: []`), and the hook exposes `newBadges` + `clearNewBadges`. `UpNextCard.tsx` renders the dialog. (Alternative if reviewers prefer: the hook takes an `onBadges` callback. Same effect.)
- Badge **names and descriptions** come from the `Badge` table and are English only, as on the Games screen and Achievements page today. Only the dialog chrome is bilingual. Noted as a known gap, not fixed here.

**Checks:** `npm run lint` + `npm run verify` in `GG/Frontend`; in the browser, accept a request that earns "Social Butterfly" on the Partners page and on the dashboard (two test users with no friends), in EN and KO at 360 px; keyboard only (Tab, Esc, focus returns to the page); accept a request that earns nothing → no dialog.

## Files

| File | Change |
|---|---|
| `GG/Backend/src/Service/milestoneService.js` | `awardBadgesSafely` / `awardFriendsBadges` return per-user results |
| `GG/Backend/src/controller/APIController.js` | `newBadges` in the accept response |
| `GG/Backend/test/friendAcceptBadges.http.test.js` | assert `newBadges` |
| `GG/Backend/test/…` (unit) | `awardBadgesSafely` return value |
| `docs/api.md` | accept response section |
| `GG/Frontend/src/api/friendsApi.ts` | `EarnedBadge` type, return type |
| `GG/Frontend/src/app/components/badges/NewBadgesDialog.tsx` | new |
| `GG/Frontend/src/app/components/MyPartners.tsx` | open the dialog |
| `GG/Frontend/src/app/components/dashboard/useUpNextActions.ts`, `UpNextCard.tsx` | open the dialog |

No migration, no new dependency, no change to which badges are awarded.

## Risks

- **Response shape change:** additive; both frontend callers are updated in the same PR. No other clients call this endpoint.
- **Ordering:** `newBadges` is only known after `awardFriendsBadges` finishes, which the controller already awaits, so latency is unchanged.
- **Conflicts:** D6KELE-90/91 (theme tokens) touch `MyPartners.tsx`; keep the edit to `handleAccept` and one render line so the merge is easy.

## Results (2026-11-24)

Implemented as planned. Small implementation choices: `awardBadgesSafely` keys its Map by `Number(userId)`; the dashboard hook exposes `newBadges` + `clearNewBadges` (not a callback); the dialog uses the `accent-gold` tokens and caps its height at the viewport so several badges scroll at 360 px.

| Check | Result |
|---|---|
| `GG/Backend` `npm run verify` (no DB) | 583 tests pass, 0 fail, DB tests skipped |
| `GG/Backend` `npm test` with a DB | **865 pass, 0 fail, 0 skipped**, including `friendAcceptBadges.http.test.js`. Run like CI: a fresh `mysql:8.0` container, `database-import-all-in-one.sql`, `npm run migrate`, tests in a `node:22` container on the same Docker network (the dev machine's own MySQL holds port 3306) |
| `GG/Backend` `npm run lint` | clean |
| `GG/Frontend` `npm run lint` | clean |
| `GG/Frontend` `npm run build` | passes |
| `GG/Frontend` `npm run typecheck` | 63 errors, the same 63 as `main`. The two in `friendsApi.ts` accept/reject only moved lines; they're the existing `http` typing mismatch (the interceptor returns `response.data`, the types say `AxiosResponse`) shared by every function in that file. No new errors |
| Browser: Partners page, EN, desktop | Accept → "Request accepted" toast + dialog with Social Butterfly. Focus moves into the dialog (on "Nice!"), the dialog has `aria-labelledby`/`aria-describedby`, Esc closes it. A second accept (badge already held) → toast only, no dialog |
| Browser: dashboard Up next, KO, 360 px viewport | Accept → dialog "새 배지 획득!" / "좋아요!", inside the viewport (16 px margins), no horizontal scroll, focus in the dialog; "좋아요!" closes it. Badge name/description in English, as noted |
| DB after the browser run | Each of the 5 users holds Social Butterfly once with one `badge_earned` event (requesters included); the 3 requests are `accepted` |
| Fixed after the first browser run | (1) After the dialog closed, focus went to `<body>`: the Accept button that opened it is removed when the request list refreshes, so Radix had nothing to return focus to. `NewBadgesDialog` now takes `returnFocusRef`; focus goes to the page heading (Partners, `<h2 tabIndex=-1>`) or the "Up next" title (dashboard, a `tabIndex=-1` span inside `CardTitle`, which doesn't forward refs in React 18). (2) The ✕ button's screen-reader name was always "Close": `ui/dialog`'s `DialogContent` gets an optional `closeLabel` (default "Close", so other dialogs are unchanged), and the badge dialog passes `t('Close', '닫기')` |
| Re-check, keyboard only (Enter on Accept, then Esc), KO | Dashboard: focus returns to "다음 일정"; ✕ reads "닫기". Partners: focus returns to "내 파트너". Lint clean; typecheck still the 63 baseline errors, none in the changed files |
