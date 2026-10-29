# Task 015 — Social stats and milestones data (backend)

| | |
|---|---|
| Source | Jira **D6KELE-44** "Social stats and milestones data - Backend" (Epic D6KELE-4, Sprint 1). Iteration Plan Feature 3 US1 AC3, AC6 |
| Specs | [features/home-dashboard.md](../features/home-dashboard.md) → "Integration contract (Sprint 1)" (`SocialStats`, `Milestones`, backend services, empty shapes), [data-model.md](../data-model.md), [security.md](../security.md) (public fields only), [development.md](../development.md) → "Writing tests" |
| Owner / reviewers | Owner: Davis Ryan. Reviewers: the owners of D6KELE-46 (SocialStatsCard / MilestonesCard), D6KELE-47 (recommendations read `social.friends` and `milestones.next`) and D6KELE-19 (summary assembly) |
| Branch | `task/015-social-milestones` |
| Plan | [015-social-milestones-plan.md](015-social-milestones-plan.md) |
| Depends on | PR #4 (merged): `localDate.js`, `UserDailyActivity`. PR #13 / D6KELE-19 (**open**): `getSummary` and its `social` / `milestones` stubs, which this task replaces |

## Why

The dashboard's Social stats and Milestones cards (D6KELE-46) need their data, and the recommendation rules (D6KELE-47) already read `social.friends` and `milestones.next`. Until this lands, `getSummary` returns empty placeholders, so every user gets the "Find a partner" card and no badge cards.

## Scope

**In scope**

1. **`src/Service/socialStatsService.js`** (new) → `getSocialStats(userId, { at })` → contract `SocialStats`:
   - `friends`: accepted `FriendRequest` rows where the user is the requester or the recipient.
   - `messagesThisWeek`: `MessageModel` rows sent by the user since Monday 00:00 in the user's time zone (`localDate.weekStart`, with that local midnight converted to a UTC instant for the query).
   - `callsAndMeetingsThisWeek`: `SUM(callsCompleted)` from `UserDailyActivity` since this week's Monday (0 until D6KELE-21's call writer lands).
   - `mostActivePartner`: the person with the most messages in either direction in the last 30 days (`MessageModel` join `ChatModel`; `ChatModel.senderId/receiverId` are text, so cast). A `PublicUser` (`id`, `firstName`, `photo`), or `null` if none.
   - A fixed number of queries, using existing indexes. Add an index in a migration only if a query is measurably slow, and coordinate the migration number.
2. **`getDashboardMilestones(userId)`** in the existing `milestoneService.js` → contract `Milestones`, built from `getAllBadgesWithProgress(userId)` (IP AC6):
   - `recent`: earned badges, newest `earnedAt` first, at most 3.
   - `next`: badges not yet earned, ranked by `currentProgress / criteriaValue` descending, at most 2 (`progress` = `currentProgress`, `goal` = `criteriaValue`).
3. **A per-call cache keyed by `criteriaType` inside `getAllBadgesWithProgress`** (same output, fewer queries). Its return shape doesn't change, because the Games page uses it.
4. **Replace the `social` and `milestones` stubs in `getSummary`** once D6KELE-19 has merged.

**Out of scope**

- UI (D6KELE-46), new badge types, changing badge criteria, the legacy `FriendsModel`.

## Acceptance criteria (from the ticket)

1. Seeded user: the counts match hand-checked SQL. A message sent Sunday 23:30 local isn't counted on Monday.
2. `mostActivePartner` contains only `id/firstName/photo`, and is `null` for a user with no messages.
3. Milestones: earned badges newest first (≤ 3), the next 2 by completion ratio. A new user gets `{ recent: [], next: [<2 easiest badges at 0>] }`, or empty if there are no active badges (see plan D2).
4. `getAllBadgesWithProgress` output is unchanged (existing-behaviour test).
5. **[BE checks]** `cd GG/Backend && npm run verify && npm run lint` pass with no new warnings. Tests in `GG/Backend/test/` ship in the same commit as the code. Any new migration runs on a freshly bootstrapped DB and `down` works.
