# Task 028 — One Matchmaking Service with configurable weights and explained scores (backend)

| | |
|---|---|
| Source | Jira **D6KELE-30** "Improve matchmaking logic/model - [Backend]" (Epic D6KELE-7). Description written in Sprint 2 planning (D6KELE-62, 2026-11-03) |
| Specs | Requirement R-01, DDD Table 2 ("Matching logic lives in one service with configurable weights … explains each match score") and Table 3, [features/matching.md](../features/matching.md) (Current, Target, Team decisions, starting weights, Acceptance), [features/home-dashboard.md](../features/home-dashboard.md) rule 5, [security.md](../security.md) |
| Owner / reviewers | Owner: Ryan Walker. Reviewers: TBD |
| Branch | `task/028-matching-service` (based on `task/027-preferred-partner-gender` until PR #33 merges) |
| Plan | [028-matching-service-plan.md](028-matching-service-plan.md) |
| Depends on | D6KELE-26 / PR #33 for the gender-preference factor (built guarded). **Blocks D6KELE-66** (Discover UI): agree on the `reasons` contract on day 1 |

## Why

v5 has three separate scoring implementations, with different weights, and none of them considers availability or explains its score:

1. `APIController.getDiscoverUsers` (`GET /api/v1/discover-users`, what users see): a SQL expression with hard-coded weights.
2. `src/Service/matchingService.js` (legacy `GET /api/findMatch/...`): different weights.
3. `src/mcp/tools/partnerMatching.js` (AI Assistant): its own scoring.

## Scope

**In scope**

1. `src/Service/matchingService.js` becomes the Matchmaking Service:
   - a pure `scorePair(viewer, candidate, weights)` → `{ score: 0–100, reasons: [...] }`;
   - factors: language pair (swap 50 / one-way 25), learning goal, communication style, commitment closeness, shared interests (5 each, cap 25), MBTI, zodiac, **availability overlap** and **gender preference**;
   - **availability:** weekly overlap of both users' `UserAvailability`, normalized to UTC (slots can cross midnight). Under 1 h/week = 0 points, then linear up to the cap at 5 h/week. If either user has no availability, **skip** the factor and normalize over the remaining factors (no penalty);
   - **gender preference:** a bonus only when the viewer has `preferred_partner_gender` and the candidate matches it. **Never a filter.** Skipped if the column isn't there yet;
   - score = earned points / max points of the applied factors × 100, rounded.
2. **Weights in config:** the `weights` block from matching.md in `config/profile-matching.json`. **No weights in code.** Invalid or missing values fall back to defaults with a warning, like `gameConfig.js`.
3. **Candidates:** `findMatches(viewerId, { filters, sort, limit, offset })`: only `visibility = Show`; exclude self, existing friends (accepted `FriendRequest`), and blocked or cooldown pairs (`FriendRequest.blockedUntil`); a fixed number of queries (no N+1).
4. **Reasons format (API contract, agree with the D6KELE-66 owner on day 1):** recommended `[{ key: 'languageSwap' }, { key: 'sharedInterests', params: { count: 3 } }, …]`, so the UI translates them. Update matching.md with the chosen format.
5. **Wire up the callers:**
   - `GET /api/v1/discover-users`: keep its query params (`learningGoal`, `communicationStyle`, `commitmentLevel`, `sort=best_match|name`), its response fields and its `PROFILE_INCOMPLETE` 403, and add `score` + `reasons`. Identity from `req.user.id` (keep `requesterId` accepted but guarded, as today's `self()` does);
   - `src/mcp/tools/partnerMatching.js` uses the service, so the assistant gives the same score for the same pair;
   - dashboard rule 5 (`findPartner`): pass the top match's `name` param. Optional if time is short; note it if skipped.
6. **Docs:** matching.md (Current → done; the reasons format), api.md (discover response).

**Out of scope**

- The Discover UI for scores and reasons (D6KELE-66).
- The preferred-gender column and form (D6KELE-26 / D6KELE-28).
- Removing the legacy `/api/findMatch` route (leave it, or make it delegate; no frontend calls it).
- Embedding similarity (later, per spec).

## Acceptance criteria (from the ticket and matching.md)

1. Discover, the assistant tool and the dashboard return the **same score** for the same pair (test).
2. Changing a weight in `profile-matching.json` changes the ranking **without code edits** (unit test with an injected config).
3. Every Discover result has a `score` and at least one reason.
4. Availability tests: 0.5 h → 0 points; 3 h → partial; 8 h → capped; a slot crossing midnight in UTC; one user with no availability → factor skipped and the score still out of 100.
5. Gender preference raises a matching candidate's score but never removes anyone (test).
6. Hidden profiles, self, friends and blocked/cooldown pairs are excluded (DB/HTTP test).
7. Discover's response time doesn't regress noticeably on the seeded data (no N+1).
8. BE checks: `cd GG/Backend && npm run verify && npm run lint` pass with no new warnings. Tests ship in the same commit as the code (pure unit tests for `scorePair`, HTTP/DB tests for Discover).
