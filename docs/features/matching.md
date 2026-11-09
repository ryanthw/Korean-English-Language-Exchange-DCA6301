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
- **Factors:** language pair (required/strongest), shared interests, learning goal, communication style, commitment level, **weekly availability overlap** (new; from `UserAvailability`, normalized to UTC). MBTI/zodiac stay as minor factors (v5 behavior; team decision 2026-10-11). **Gender preference** is a score factor, never a filter (see below).
- **Explainable:** every result includes `score` (0–100) and `reasons[]` (e.g., `"Language swap"`, `"3 shared interests"`, `"4 h weekly overlap"`), shown on Discover cards and the dashboard.
- Only `visibility = Show` profiles. Exclude self, existing friends and blocked/cooldown pairs (`FriendRequest.blockedUntil`).
- Embedding similarity is a **possible later strategy**, not this semester.

## Team decisions (2026-10-11)

- **Gender preference: a score factor only.** Nobody is hidden. v5 had **no** preference field (the v5 release notes claim one, but only the user's own `gender` was stored). **Stored since task 027 (D6KELE-26):** nullable `UserProfile.preferred_partner_gender` (migration 32; `NULL` = no preference, otherwise one of `genderOptions` in `profile-matching.json`). It's private to its owner. Users set it with the optional "Preferred partner gender" dropdown in `CreateProfile`/`EditProfile` (default "No preference"), and only they see it on `ViewProfile` (task 035, D6KELE-28). The bonus applies only when the viewer has a preference and the candidate matches it.
- **MBTI and zodiac:** keep as minor factors.
- **Availability overlap:** compute weekly overlap in UTC from both users' `UserAvailability`. **< 1 h/week = 0 points.** Points scale linearly from 1 h up to a cap at **5 h/week**. If either user has no availability set, the factor is skipped (no penalty) and the score is normalized over the remaining factors.

Starting weights for `profile-matching.json` (v5 values kept; new factors marked; tune via config):

```json
"weights": {
  "languageSwap": 50, "languageOneWay": 25,
  "learningGoal": 40, "communicationStyle": 40,
  "commitmentMax": 25, "commitmentStepPenalty": 5,
  "interestEach": 5, "interestCap": 25,
  "mbti": 15, "zodiac": 15,
  "availabilityMax": 25, "availabilityMinHours": 1, "availabilityCapHours": 5,
  "genderPreference": 10
}
```
`availabilityMax` and `genderPreference` are new, and their values are starting points the team can tune.

## Acceptance

- Discover, dashboard and assistant return the same score for the same pair.
- Changing a weight in `profile-matching.json` changes ranking without code edits (unit test).
- Each recommended partner shows at least one human-readable reason.
