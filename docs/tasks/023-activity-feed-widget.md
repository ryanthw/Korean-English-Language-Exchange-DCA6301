# Task 023 — Activity feed widget (frontend)

| | |
|---|---|
| Source | Jira **D6KELE-50** "Activity feed widget - Frontend" (Epic D6KELE-4). DDD Table 5 (activity feed). Description written for D6KELE-43 (2026-10-23) |
| Specs | [features/home-dashboard.md](../features/home-dashboard.md) → Widgets (Activity feed: read ones dimmed), "Integration contract (Sprint 1)" (`ActivityItem`, `ActivityEventType`, `ActivityFeed.tsx` props, Empty states, Frontend rules), [ui-spec.md](../ui-spec.md) |
| Owner / reviewers | Owner: Daniel Lim. Reviewers: Ryan Walker, Davis Ryan |
| Branch | `task/023-activity-feed-widget` |
| Plan | [023-activity-feed-widget-plan.md](023-activity-feed-widget-plan.md) |
| Depends on | Fixture (D6KELE-10) with one item of each type. D6KELE-49 / PR #26 (backend, same owner) defines the per-type `entityType`/`preview` table. D6KELE-24 wires the real data and `dashboardApi.markActivityRead` |

## Why

The dashboard's activity slot is still a "Coming soon" placeholder. The feed shows the 20 newest things that happened to the user (messages, postcards, friend requests, challenges, team invites, badges, scheduled meetings, completed quests) so they can catch up and jump straight to each one.

## Scope

**In scope**

1. `ActivityFeed.tsx` `{ data?: ActivityItem[]; loading?: boolean; onMarkRead: (ids: number[]) => Promise<void> }` (contract).
2. One row per event: actor avatar (or an icon for system events), a localized sentence per `type` (e.g. `postcard`: "{name} sent you a postcard" / "{name}님이 엽서를 보냈어요"), preview, relative time. Read items dimmed (team decision 2026-10-11).
3. Click → mark that item read + navigate: message → `/chat/{actor.id}`, postcard → `/postcards`, friend_request → `/partners`, challenge / team_invite / badge_earned / quest_completed → `/games`, meeting → `/schedule`. A "Mark all as read" button.
4. Skeleton and the contract empty state.
5. Fixture: one item of each of the 8 types. Swap the placeholder in `HomeDashboard.tsx`.

**Out of scope**

- Backend (D6KELE-49), the `markActivityRead` API call and data wiring (D6KELE-24), pagination beyond 20, real-time updates.

## Acceptance criteria (from the ticket)

1. All 8 types render in EN/KO and link correctly. Clicking dims the item.
2. FE checks: `cd GG/Frontend && npm run lint && npm run verify` pass. Checked in the browser in English and Korean at 360 px wide with no horizontal scroll. All strings use `t('English', '한국어')`. Uses `components/ui/*` and theme tokens only.
