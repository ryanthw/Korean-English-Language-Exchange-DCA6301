# Task 036 — Friends badges count FriendRequest, not legacy FriendsModel (backend)

| | |
|---|---|
| Source | Jira **D6KELE-55** "Friends badges should count FriendRequest, not legacy FriendsModel - Backend" (Epic D6KELE-4). Follow-up from D6KELE-44 / PR #19, [task 015 plan](015-social-milestones-plan.md) D6 |
| Specs | [data-model.md](../data-model.md) (FriendRequest is the source of truth), [features/home-dashboard.md](../features/home-dashboard.md) → Definitions → Friends, `SocialStats.friends` |
| Owner / reviewers | Owner: Ryan Walker. Reporter: Davis Ryan. Reviewers: TBD |
| Branch | `task/036-friends-badge-source` |
| Plan | [036-friends-badge-source-plan.md](036-friends-badge-source-plan.md) |

## Why

The "Social Butterfly" (1 friend) and "Popular" (10 friends) badges use `getUserStat('friends_count')` in `GG/Backend/src/Service/milestoneService.js`, which counts rows in the legacy `FriendsModel` table. The dashboard's `social.friends` counts accepted `FriendRequest` rows, which data-model.md names as the source of truth. The two can disagree on the same card (e.g. "3 friends" next to "Social Butterfly 0/1").

## Scope

**In scope**

1. Switch `friends_count` to accepted `FriendRequest` rows where the user is requester or recipient.
2. Users who already earned the badge from `FriendsModel` rows keep it (D1).
3. Award badges when a friend request is accepted, for both users (owner decision D3, 2026-11-09).
4. Tests: a DB test showing the badge progress matches `social.friends`.

**Out of scope**

- Removing `FriendsModel` or its readers (still open from the PR #8 review).
- New badges or changed badge goals.

## Acceptance criteria

- AC1: `friends_count` progress for a user equals `getSocialStats(user).friends` (accepted `FriendRequest` rows, either side).
- AC2: `FriendsModel` rows with no accepted `FriendRequest` don't count; pending, rejected, cancelled and removed requests don't count.
- AC3: Badges already earned stay earned.
- AC4: `npm run verify` and `npm run lint` pass with no new warnings; the DB tests pass against the dev DB.
- AC5: Accepting a friend request awards any met badges (e.g. "Social Butterfly") to both users; a badge error never fails the accept, and the response body is unchanged.
