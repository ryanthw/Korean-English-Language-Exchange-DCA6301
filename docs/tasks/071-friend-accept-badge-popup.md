# Task 071 — Show a pop-up when badges are earned by accepting a friend request

| | |
|---|---|
| Source | Jira **D6KELE-76** "Show a pop-up when badges are earned by accepting a friend request". Follow-up from D6KELE-55, [task 037 plan](037-friends-badge-source-plan.md) decision D3a |
| Specs | [api.md](../api.md) → Conventions, [design/ui-spec.md](../design/ui-spec.md), [features/home-dashboard.md](../features/home-dashboard.md) (Up next inline Accept) |
| Owner / reviewers | Owner: Davis Ryan. Reporter: Ryan Walker. Reviewers: TBD |
| Branch | `task/071-friend-accept-badge-popup` |
| Plan | [071-friend-accept-badge-popup-plan.md](071-friend-accept-badge-popup-plan.md) |

## Why

Since task 037, `PUT /api/v1/friendRequests/:requestId/accept` awards friends badges (e.g. "Social Butterfly") to both users, but **silently**: the 200 body is unchanged and the only trace is a `badge_earned` activity event. Games already show new badges from the `newBadges` field their endpoints return (`Games.tsx`). Accepting a friend should feel the same.

## Scope

**In scope**

1. Backend: add `newBadges` (the **accepting** user's newly earned badges, same shape as the game endpoints) to the accept response. Additive contract change; document it in `docs/api.md`.
2. Frontend: show a badge pop-up after accepting a friend request in both places that accept:
   - `MyPartners.tsx` (Partners page, pending requests);
   - the dashboard's inline Accept (`dashboard/useUpNextActions.ts`).
   Bilingual copy (`t('English', '한국어')`).
3. Decide whether the requester (not on the page when the request is accepted) gets a pop-up on their next visit, or whether the activity feed is enough (plan D3).

**Out of scope**

- Changing which badges accept awards (task 037: friends badges only).
- Restyling the Games results badge card (D6KELE-91 moves Games to theme tokens).
- Badge pop-ups for any other action.

## Acceptance criteria

1. Accepting a request that earns a badge returns `200 { message, newBadges: [ … ] }` with the accepting user's new badges; otherwise `newBadges: []`. The requester's badges are never in the body.
2. A badge failure still doesn't fail the accept (task 037 behavior); `newBadges` is `[]` in that case.
3. After accepting on the Partners page or the dashboard, a pop-up lists each new badge (icon, name, description). No pop-up when `newBadges` is empty.
4. The pop-up works by keyboard (focus trapped, Esc closes, focus returns), is announced to screen readers, and fits at 360 px in EN and KO.
5. Tests: the accept HTTP test (`test/friendAcceptBadges.http.test.js`) checks `newBadges`; the unit test for the badge helper covers the per-user result.
6. **[BE checks]** `cd GG/Backend && npm run verify && npm run lint`. **[FE checks]** `cd GG/Frontend && npm run lint && npm run verify`; checked in the browser in EN and KO at 360 px.

**Depends on:** D6KELE-55 (merged).
