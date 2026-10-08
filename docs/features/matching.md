# Feature: Better Partner Matching (improvement)

Requirement R-01. Sources: DDD Table 2 ("Matching logic lives in one service with configurable weights … explains each match score"), Table 3.

## Current (v5)

There are **three** separate scoring implementations:

1. `APIController.getDiscoverUsers` (`GET /api/v1/discover-users`). This is the one users see on Discover. It's a SQL expression with hard-coded weights (raw max 210, normalized to 0–100): language tandem 50 (perfect swap) / 25 (one-way), learning goal 40, communication style 40, commitment closeness up to 25, MBTI 15, zodiac 15, shared interests 5 each (cap 25).
2. `Service/matchingService.js` (`GET /api/findMatch/...`, legacy) has different weights (gender, profession, age, …).
3. `mcp/tools/partnerMatching.js`, used by the AI Assistant.

It does **not** consider availability overlap, and it doesn't explain scores.

## Target

- **One Matchmaking Service** (`Service/matchingService.js`) used by Discover, the Home Dashboard recommendations and the AI Assistant tool.
- **Weights in config:** add a `weights` block to `GG/Backend/config/profile-matching.json`. No weights in code.
- **Factors:** language pair (required/strongest), shared interests, learning goal, communication style, commitment level, **weekly availability overlap** (new; from `UserAvailability`, normalized to UTC). MBTI/zodiac stay as minor factors (v5 behavior) unless the team decides otherwise (`TODO(team)`).
- **Explainable:** every result includes `score` (0–100) and `reasons[]` (e.g., `"Language swap"`, `"3 shared interests"`, `"4 h weekly overlap"`), shown on Discover cards and the dashboard.
- Only `visibility = Show` profiles. Exclude self, existing friends and blocked/cooldown pairs (`FriendRequest.blockedUntil`).
- Embedding similarity is a **possible later strategy**, not this semester.

## Open decisions — `TODO(team)`

- Final weights and whether gender preference (mentioned in v5 release notes) is a filter or a factor.
- Minimum availability overlap that counts.

## Acceptance

- Discover, dashboard and assistant return the same score for the same pair.
- Changing a weight in `profile-matching.json` changes ranking without code edits (unit test).
- Each recommended partner shows at least one human-readable reason.
