# Plan: Task 079, friend endpoints return other users' email (D6KELE-123)

**Status:** fix approved by the ticket owner (Ryan Walker) 2026-11-29 as a separate small PR after #57. Branch `task/079-friend-email-exposure` (079 was free on origin and in open PRs on 2026-11-29).

**Ticket:** [D6KELE-123](https://dca-6301.atlassian.net/browse/D6KELE-123) (Bug, Sprint 3). Found in the D6KELE-37 matching QA run, finding M9 in `docs/qa/matching-test-plan.md`. **Refs:** `docs/security.md` → "Public profile fields" ("**Email is never public.**"), [task 077 plan](077-getuser-account-exposure-plan.md) (same class of leak).

## Problem (verified in the code)

| Endpoint | Where | Leak |
|---|---|---|
| `GET /api/v1/friendRequests/:userId` | `APIController.getFriendRequests` | `ua.email AS requesterEmail` (incoming) and `recipientEmail` (outgoing): each side of a pending request gets the other's email. My Partners shows it under the requester's name (`MyPartners.tsx`) |
| `GET /api/v1/friends/:userId` | `APIController.getTrueFriendsList` | `u.email` for every friend (both `UNION` halves). Schedule uses it only as a name fallback |
| `GET /api/challenges/friends/:userId` | `challengeRoutes.js` → `getFriendOptions` | `email` on every opponent option. No frontend reads it (found while fixing the two above) |

All three routes already have `self()` guards, so the leak is to the other side of a request or friendship, not to anyone.

## Decisions (Ryan Walker, 2026-11-29)

| # | Question | Decision |
|---|---|---|
| D1 | Fix only friend requests (what the QA run found), or the friends list too? | **Both.** The challenge opponent list is the same leak on another friends list, so it is included |
| D2 | What replaces the email line on the incoming-request card? | **Nothing.** The card shows the name with Decline / Accept; no new strings |
| D3 | Jira ticket? | **Filed** D6KELE-123, linked to D6KELE-37 |

## Changes

1. Backend: drop `email` from the two `getFriendRequests` queries, both `getTrueFriendsList` queries, and `getFriendOptions` + its response mapping.
2. Frontend: drop `email`, `requesterEmail`, `recipientEmail` from `api/friendsApi.ts`; remove the email line in `MyPartners.tsx`; Schedule's three name fallbacks skip `email` (a nameless friend shows `User <id>`; names are required at signup).
3. Docs: `security.md` (D6KELE-123 note), test plan M9 status.

## Tests

- `test/friendEmailExposure.http.test.js` (DB, runs in CI): A → B pending, A → C accepted. B's incoming, A's outgoing, A's friends list and A's challenge opponents have the names and no `email` key or address. All three fail on the old code.
- Manual: My Partners (incoming card) and Schedule (friend picker) in EN and KO at 360 px.
