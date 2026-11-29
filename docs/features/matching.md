# Feature: Better Partner Matching (improvement)

Requirement R-01. Sources: DDD Table 2 ("Matching logic lives in one service with configurable weights … explains each match score"), Table 3.

## Before task 028 (v5)

There are **three** separate scoring implementations:

1. `APIController.getDiscoverUsers` (`GET /api/v1/discover-users`). This is the one users see on Discover. It's a SQL expression with hard-coded weights (raw max 210, normalized to 0–100): language tandem 50 (perfect swap) / 25 (one-way), learning goal 40, communication style 40, commitment closeness up to 25, MBTI 15, zodiac 15, shared interests 5 each (cap 25).
2. ~~`Service/matchingService.js` (`GET /api/findMatch/...`, legacy)~~ had different weights (gender, profession, age, …). Removed in task 044 (D6KELE-73).
3. `mcp/tools/partnerMatching.js`, used by the AI Assistant.

It does **not** consider availability overlap, and it doesn't explain scores.

## Implemented (task 028, D6KELE-30)

`src/Service/matchingService.js` is the Matchmaking Service. Discover, the AI Assistant's `partnerMatching` tool and the dashboard's find-partner card (rule 5) all call `findMatches`, so a pair gets the same score and reasons everywhere. The legacy `checkFriends` (`GET /api/findMatch`) was removed in task 044 (D6KELE-73).

- **Weights:** `config/profile-matching.json` → `weights` (the block below), read once at startup by `readMatchingWeights`. A missing or invalid key falls back to its default with a warning. `GET /api/v1/profile-customization-options` doesn't return the weights.
- **Score** (`scorePair`): language pair (swap or one side), shared interests (by id, capped), learning goal, communication style, commitment closeness, MBTI and zodiac are always applied (max 210 with the default weights, the same 0–100 as v5 for these factors). **Availability** is applied only when both users have slots: weekly overlap in hours, with each slot read as wall-clock time in its owner's `default_time_zone` and converted to UTC for the current week (DST-aware; slots may cross midnight). Under `availabilityMinHours` = 0 points; from there `availabilityMax × min(h, availabilityCapHours) / availabilityCapHours` (1 h = 5, 3 h = 15, ≥ 5 h = 25 with the defaults). **Gender preference** is applied only when the viewer has `preferred_partner_gender`: the full weight if the candidate's `gender` matches, else 0. Nobody is filtered out. `score = round(100 × earned / max of the applied factors)`.
- **Reasons** (`reasons: [{ key, params? }]`, strongest first; keys + params so a client can translate them and skip unknown keys. No UI shows them yet: D6KELE-66, the Discover cards, was dropped on 2026-11-11):

  | key | params | When |
  |---|---|---|
  | `languageSwap` | none | They speak what you learn and learn what you speak |
  | `languageOneWay` | none | One side of that fits |
  | `sharedInterests` | `count` | At least one shared interest |
  | `learningGoal` | none | Same learning goal |
  | `communicationStyle` | none | Same communication style |
  | `similarCommitment` | none | Commitment levels at most 1 apart |
  | `availabilityOverlap` | `hours` (whole, ≥ 1) | Overlap ≥ `availabilityMinHours` |
  | `sameMbti` / `sameZodiac` | none | Same MBTI / zodiac |
  | `genderPreference` | none | Matches the viewer's preference (only the viewer sees their reasons) |
  | `speaks` | `language` | Fallback when nothing above applies: the candidate's native language |

- **Candidates** (`findMatches`): `visibility` Show (or unset), a native language set (task 042: nobody can exchange with a profile that has none, and it makes the `speaks` fallback always available, so every result has a reason), not the viewer, no `pending`/`accepted` `FriendRequest`, no legacy `FriendsModel` friendship, and no `removed` or `rejected` (declined) pair whose `blockedUntil` is still in the future. Removing a friend or declining a request sets `blockedUntil` 24 h ahead, and `POST /api/v1/addTrueFriend` answers 429 (`READD_COOLDOWN` or `DECLINE_COOLDOWN`) until then (decline cooldown: D6KELE-37). Four queries whatever the number of candidates (viewer, candidates, interests, availability); scoring and sorting happen in JS. Private profile fields (email, `preferred_partner_gender`) are never returned, and `search` matches names only.
- **Language fit** (`languageFit`, `languageFitGroups`): `swap`, `oneWay` or none, from the two users' languages alone (not the weights or reasons, so a weight of 0 doesn't change it). Learning goal and style together outweigh a swap, so the score order alone can put same-language candidates first (task 042, PR #34 review).
- **Assistant** (`partnerMatching`): only candidates with a language fit, swaps first, then one-way fits, scores and reasons unchanged (the same as Discover). Its criteria (`zodiac`, `mbti` from the user's message) then re-rank: matching partners first, swaps first within each group.
- **Dashboard find-partner card** (rule 5): names the top language fit (swaps first), not the top score.
- **Discover** still lists candidates without a language fit, ranked by score (v5 behavior). Whether a language fit should be required there too is an open team question (task 042).

## Target

- **One Matchmaking Service** (`Service/matchingService.js`) used by Discover, the Home Dashboard recommendations and the AI Assistant tool.
- **Weights in config:** add a `weights` block to `GG/Backend/config/profile-matching.json`. No weights in code.
- **Factors:** language pair (required/strongest), shared interests, learning goal, communication style, commitment level, **weekly availability overlap** (new; from `UserAvailability`, normalized to UTC). MBTI/zodiac stay as minor factors (v5 behavior; team decision 2026-10-11). **Gender preference** is a score factor, never a filter (see below).
- **Explainable:** every result includes `score` (0–100) and `reasons[]` (keys + params; see Implemented above). No UI shows them: D6KELE-66 (Discover cards) was dropped on 2026-11-11.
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
