# Task 028 plan — One Matchmaking Service with configurable weights and explained scores

Status: **approved by the ticket owner (Ryan Walker), 2026-11-07: all recommendations (D1–D9) as written.** The D1 `reasons` contract is posted on D6KELE-30 and D6KELE-66 for the D6KELE-66 owner. Implemented on `task/028-matching-service`.

Task: [028-matching-service.md](028-matching-service.md) · Jira D6KELE-30

## What the code does today (findings)

1. **Discover** (`APIController.getDiscoverUsers`, `GET /api/v1/discover-users?requesterId=`, guarded by `self('query.requesterId')`, so `requesterId` is required and must be the session user):
   - Returns `{ message, data: rows }` with **no limit**. Each row: account fields (including `email`, removed in task 002), the profile's public and v5 fields, `badgeCount`, `badgeIcons`, `interestNames` (`a||b`), and `matchScore` (0–100).
   - Scoring is one SQL expression over a self-join (`up` = candidate, `rp` = viewer), raw max 210: language swap 50 / one-way 25 (case-insensitive, trimmed), learning goal 40, communication style 40, commitment `max(0, 25 − 5·|Δ|)`, MBTI 15, zodiac 15, shared interests 5 each, capped at 25 (by `interest_id`). `ROUND(100 · raw / 210)`.
   - Filters in SQL: `learningGoal`, `communicationStyle`, `commitmentLevel` (+ `commitmentFlex` 0–2), `search` (name/email `LIKE`). `sort=name|best_match` (ties broken by first and last name).
   - Exclusions: self, `visibility` not `Show` (`NULL`/`''` count as Show), any `FriendRequest` with status `pending` or `accepted`, and legacy `FriendsModel` friends. **Not excluded:** `removed` pairs still in their 24 h re-add cooldown (`blockedUntil > now`).
   - A fallback query for DBs without migration 15 (returns `matchScore: 0`).
   - 403 `PROFILE_INCOMPLETE` when the viewer's profile is incomplete.
2. **The frontend** (`discoverApi.ts` → `Discover.tsx`) only sends `requesterId` and only reads id, names, languages, proficiency, interests, bio, level, badges and image. It ignores `matchScore`, the filters and `sort`. Nothing else calls `discover-users`.
3. **AI Assistant tool** (`mcp/tools/partnerMatching.js`, called in-process from `aiAssistantController`):
   - Candidates: **exact** language swap only, **any visibility** (hidden profiles included), friends **not** excluded.
   - Its own score (100 base + interests by name + age + same gender + profession + goal/style/commitment + criteria bonuses for `zodiac`/`mbti` from the user's message). Top 10.
   - **N+1:** one `UserAccount.findByPk` per candidate.
   - `formatToolResponse` turns the result into the reply text locally. The tool result isn't sent to Gemini, but the reply is stored in the conversation, and later turns send recent history to Gemini (a v5 behavior; see Risks).
4. **Legacy `findMatch`** (`matchingService.checkFriends`): yet another score. Crashes with fewer than six candidates. No frontend caller. D6KELE-73 covers removing it.
5. **Dashboard rule 5** (`recommendationService.findPartnerCard`): `find-partner` with `params: {}` when the user has no friends. home-dashboard.md allows an optional `name` (top match). **The frontend ignores `params.name`** for this card (`recommendations.ts`), so passing it has no visible effect yet.
6. **Availability** (`UserAvailability`): `day_of_week` (`'Monday'`…), `start_time` / `end_time` (`TIME`), with no date or zone. The rest of the app reads these as **wall-clock times in the owner's `UserProfile.default_time_zone`**. `meetingSchedule.js` (task 007) does this and already has pure helpers (`parseSlot`, `localToInstant`, DST-aware, end ≤ start = runs past midnight). `scheduleMeeting.js` does its own ad-hoc conversion.
7. **Friendship states:** `FriendRequest.status` ∈ `pending | accepted | rejected | cancelled | removed`. A removal sets `blockedUntil = now + 24 h` (`READD_COOLDOWN_HOURS`), and `addFriend` refuses a re-add until then.
8. **Config:** `GET /api/v1/profile-customization-options` returns the **whole** `profile-matching.json`, read once and cached by `profileValidation.js`. PR #33 adds `genderOptions` there.
9. **The DDD** (Table 2 and the dashboard data table) says: one service with configurable weights that explains each score; the dashboard's recommended partners are "computed live by the Matchmaking Service; only users with visibility = Show", showing only public fields. No conflict with matching.md.

## Decisions (ticket owner)

| # | Question | Options | Recommendation |
|---|---|---|---|
| D1 | **The `reasons` contract** (shared with D6KELE-66) | (a) `reasons: [{ key, params? }]`, **strongest first**, keys from a fixed list (below). The UI maps keys to `t()` strings and skips unknown keys. (b) Plain English strings, as matching.md's examples show. | **(a).** Bilingual, and the same pattern as the dashboard's `reasonKey` + `params`. Keys: `languageSwap`, `languageOneWay`, `sharedInterests {count}`, `learningGoal`, `communicationStyle`, `similarCommitment`, `availabilityOverlap {hours}`, `sameMbti`, `sameZodiac`, `genderPreference`, and the fallback `speaks {language}` (D3). Once you approve, I post this on D6KELE-30 and D6KELE-66 (which has **no owner yet**). |
| D2 | **Availability points between 1 h and 5 h** (the spec says "< 1 h = 0, linear up to a cap at 5 h") | (a) **Proportional with a 1 h threshold:** `max × min(h, 5) / 5` for h ≥ 1, else 0. 1 h = 5 pts, 3 h = 15, ≥ 5 h = 25. (b) Ramp from 0 at 1 h: `max × (min(h, 5) − 1) / 4`. 1 h = 0, 3 h = 12.5. | **(a).** The spec names 1 h as a threshold, which only matters if 1 h earns something, and a "1 h/week overlap" reason should come with points. Both thresholds stay in config (`availabilityMinHours`, `availabilityCapHours`). |
| D3 | **AC3 says every result has at least one reason**, but a candidate can score 0 (no language fit, nothing shared) | (a) **Fallback reason** `{ key: 'speaks', params: { language: <candidate's native language> } }` when no factor produced one. It's always true and still useful for an exchange app. (b) Hide candidates with no language fit at all (changes who appears on Discover). | **(a).** Doesn't change who is listed, and (b) is a product decision bigger than this ticket. |
| D4 | **Discover response fields** | (a) **Add `score` and `reasons`, and keep `matchScore`** with the same value as `score` (marked deprecated in api.md). (b) Replace `matchScore` with `score`. | **(a).** The ticket says keep the response fields. Nothing reads `matchScore`, so it can be dropped later. |
| D5 | **Exclusions** | (a) **Keep today's Discover exclusions** (self, not Show, `pending`/`accepted` requests, legacy `FriendsModel` friends) and **add** `removed` pairs with `blockedUntil > now`. Apply the **same** candidate rules to the assistant tool. (b) Only what the ticket lists (accepted friends + cooldown), so pending requests reappear. | **(a).** It keeps Discover's current behavior and adds the missing cooldown. For the assistant this is a **behavior change**: it stops suggesting hidden profiles and existing friends, and no longer requires an exact language swap (~~swaps still rank first~~ **wrong**: goal and style together outscore a swap; corrected in task 042, which keeps only language fits in the assistant, swaps first). That's the "same score, same candidates" goal, and it fixes a privacy gap (hidden profiles). |
| D6 | **The assistant's `zodiac`/`mbti` criteria** (today a +5 score bonus) | (a) **Re-rank only:** candidates matching the criteria come first (by score within each group). The score itself is unchanged. (b) Filter to matching candidates only. (c) Keep a score bonus. | **(a).** (c) would break AC1 (same score everywhere). (b) can return nothing. |
| D7 | **Legacy `GET /api/findMatch`** | (a) **Leave it untouched** and mark `checkFriends` deprecated in a comment. D6KELE-73 removes or replaces it. (b) Make it delegate to `findMatches`. | **(a).** No caller, and D6KELE-73 is already rethinking that endpoint's output, so changing it twice is wasted work. |
| D8 | **Dashboard rule 5** (optional in the ticket) | (a) **Do it:** when the user has no friends, `loadFacts` asks the service for the top match and the card gets `params: { name: firstName }`. Any error → the card without a name, never a failed dashboard. (b) Skip it and note it. | **(a)**, as the last step, and dropped first if time runs out. The DDD says the dashboard's partner recommendation comes from the Matchmaking Service. The frontend doesn't show the name yet; a one-line copy change ("Find a partner like {name}") can follow in D6KELE-66 or its own ticket. |
| D9 | **The Discover fallback query** for DBs without migration 15 | (a) **Remove it.** Every deployed and CI DB has migrations through 28, and keeping it means maintaining two candidate queries. (b) Keep it and score its rows too. | **(a)**, listed for review because it's a behavior change for un-migrated DBs (they get a 500 instead of unscored results). |

**The gender-preference factor**, as the ticket specifies: it's an *applied* factor (in the denominator) only when the viewer has a preference. A non-matching candidate then scores a little lower (e.g. 168/210 = 80 → 168/220 = 76), but nobody is removed. That's what "a score factor" means, and the AC5 test shows it.

## Design

### Pure core (no DB)

- **`readMatchingWeights(block)`** (in `matchingService.js`): the 14 keys from matching.md. Each must be a finite number ≥ 0; `interestCap`, `availabilityCapHours` > 0; `availabilityCapHours` > `availabilityMinHours`. A missing or invalid key → its default plus **one** `console.warn` naming the key. The defaults are the matching.md starting values, kept in one frozen object as `gameConfig.js` does. ("No weights in code" means the **live** values come from config; the defaults are only a safety net.)
- **`weeklyOverlapHours(slotsA, zoneA, slotsB, zoneB, at = new Date())`**: each user's slots → UTC intervals within one reference week (the week containing `at`, so DST offsets are the current ones), using `meetingSchedule.parseSlot` + `localToInstant`. Slots that run past midnight end the next day; intervals that cross the week's end wrap to its start. Merge each user's own intervals (overlapping slots aren't double-counted), then sum the intersections. Unparseable slots are ignored.
- **`scorePair(viewer, candidate, weights, { at })`** → `{ score, reasons }`. Both inputs are plain objects: `{ native_language, target_language, learning_goal, communication_style, commitment_level, mbti, zodiac, gender, preferred_partner_gender, default_time_zone, interestIds: Set, availability: [{ day_of_week, start_time, end_time }] }`.
  - Factors and their max: language `languageSwap` (swap) / `languageOneWay`, learning goal, communication style, commitment `max(0, commitmentMax − commitmentStepPenalty·|Δ|)`, interests `min(cap, each × shared)`, MBTI, zodiac: always applied (as in v5, so the base max is 210 with the default weights). Availability: applied only if **both** have at least one valid slot. Gender: applied only if the viewer has a preference.
  - Comparisons match today's SQL: languages, MBTI and zodiac trimmed and case-insensitive; goal and style exact and non-empty; interests by id.
  - `score = round(100 × earned / maxApplied)`, clamped 0–100.
  - Reasons: one per factor that earned points (commitment only when |Δ| ≤ 1, availability only at ≥ `availabilityMinHours`), ordered by points earned (ties in the factor order above). `availabilityOverlap.hours` is rounded to the nearest whole hour (min 1). If none, the D3 fallback.
- **`rankMatches(scored, sort)`**: `best_match` = score desc, then first name, last name, id; `name` = first name, last name, id.

### DB layer (fixed query count)

**`findMatches(viewerId, { filters = {}, sort = 'best_match', limit, offset = 0, at } = {})`**:

1. The viewer's profile (1 query). Missing → `{ viewer: null, matches: [] }`. The callers decide (Discover's 403 stays in the controller).
2. Candidates: today's Discover SQL **without** the score expression, moved from the controller into the service: same columns, badge joins, `interestNames`, filters, search and exclusions, plus `AND NOT EXISTS (… status = 'removed' AND blockedUntil > ?)` (1 query).
3. `UserInterest` rows for the viewer + all candidates: one `WHERE user_id IN (…)` (1 query).
4. `UserAvailability` rows for the viewer + all candidates: one `IN (…)` (1 query).
5. Score in JS, sort, then apply `offset`/`limit`.

That's **4 queries whatever the candidate count.** A DB test asserts the count is the same for 2 and 6 candidates by counting `pool.execute`/`sequelize.query` calls. Ids in `IN (…)` are chunked at 1,000 if the user base ever gets large; not needed today.

Each match: the candidate row plus `score` and `reasons`. The service never returns `preferred_partner_gender` or other private fields for candidates. It isn't selected, and the PR #33 helper strips it from anything that is.

### Callers

- **Discover:** the controller keeps parsing and validating the query params, the 403 and the response shape. It calls `findMatches(req.user.id, { filters, sort })` and returns `data` rows with `score`, `reasons` and `matchScore = score`. The `self('query.requesterId')` guard stays, so `requesterId` is still required and must match the session.
- **Assistant tool:** `findMatches(userId, { sort: 'best_match' })`, D6 re-rank, top 10. The output keeps its fields. `compatibilityScore` becomes the 0–100 score, and `reasons` is added. The `firstName`/`lastName` come from the candidate rows, so the N+1 is gone. `formatToolResponse` prints `Compatibility Score: 87%` and leaves the rest of the reply unchanged.
- **Dashboard (D8):** in `recommendationService.loadFacts`, only when `friendsCount === 0`: `findMatches(userId, { limit: 1 })` in the existing `Promise.all`. `findPartnerCard(topMatchName)` adds `name` when present. A failure is logged, and the card still shows without a name.
- **`GET /api/v1/profile-customization-options`** keeps returning only the profile option lists, without `weights`, so this ticket doesn't change that endpoint's contract (implementation detail, my call).

## Implementation details (my call, listed for the report)

- Branch based on `task/027-preferred-partner-gender` (PR #33), because the gender factor needs the column. Rebase onto `main` once #33 merges. If #33 changes in review, rebase this branch.
- One module, `src/Service/matchingService.js`, as matching.md says. The legacy `checkFriends` stays in the file, marked deprecated (D7). Pure helpers are exported for tests.
- Interest overlap uses `interest_id` (as Discover does today), not names (as the assistant did).
- `scorePair` takes `at` for the availability reference week, so tests are deterministic.

## Steps and tests

Each step is one commit with its tests and keeps the app runnable.

1. **Weights config.** The `weights` block in `profile-matching.json`, `readMatchingWeights`, and the options endpoint keeps its current shape.
   - `test/matchingService.test.js` (unit): defaults when the block is missing; each invalid kind (negative, string, `NaN`, cap ≤ min) → default + one warning; valid overrides kept.
2. **Availability overlap.** `weeklyOverlapHours`.
   - Unit: 0.5 h → 0.5; 3 h; 8 h; no slots → 0; overlapping slots of one user aren't double-counted; **a slot crossing midnight in UTC** (e.g. Seoul Mon 07:00–10:00 = Sun 22:00–Mon 01:00 UTC vs New York Sun 17:00–21:00); two zones with a DST offset fixed by `at`; a slot crossing the week's end (Sat → Sun UTC); invalid slots ignored.
3. **`scorePair` and reasons.**
   - Unit: each factor alone; the v5 SQL and `scorePair` agree on a few fixture pairs (same default weights → same 0–100 score); availability 0.5 h → 0 pts, 3 h → partial, 8 h → capped; one side without availability → skipped and the score is still out of 100; gender preference raises a matching candidate and the factor is skipped without a preference; reasons ordered by points; commitment reason only at |Δ| ≤ 1; the fallback reason; **an injected config with a changed weight changes the ranking of two fixed candidates** (AC2).
4. **`findMatches`** (DB layer moved from the controller, plus the cooldown exclusion).
   - `test/matchingService.db.test.js` (skips without `DB_HOST`; creates and deletes its own users): excludes self, `Hide`, accepted, pending, `removed` within cooldown; **includes** `removed` after the cooldown has passed, `rejected`, and `visibility` `NULL`; filters and `sort=name` still work; the query count is the same for 2 and 6 candidates.
5. **Discover uses the service.**
   - `test/discoverUsers.http.test.js` (DB cases skip without `DB_HOST`): every row has `score` (0–100), `matchScore === score` and ≥ 1 reason; existing fields still present; 403 `PROFILE_INCOMPLETE` unchanged; `requesterId` of another user still 403 (the existing identity-guard test keeps passing); `learningGoal` filter and `sort=name`.
   - A manual timing of Discover on the seeded data before/after (AC7), recorded in Results.
6. **Assistant tool uses the service.**
   - DB test: for the same viewer and candidate, `partnerMatching` and Discover return the same `score` (AC1); a hidden profile and a friend aren't suggested; criteria re-rank without changing scores.
7. **Dashboard rule 5 (D8).**
   - Unit (`recommendationService.test.js`): `findPartnerCard('Mina')` has `params.name`, and without a name `params` stays `{}`. DB test: with no friends the card names the same top match Discover ranks first (AC1); a thrown error in the matching call → the card without a name.
8. **Docs.** matching.md (Current → done, the reasons contract and the D2 formula), api.md (Discover's `score`/`reasons`/`matchScore`, the cooldown exclusion), home-dashboard.md (rule 5 now fills `name`), security.md (the assistant no longer suggests hidden profiles).

Final checks: `cd GG/Backend && npm run verify && npm run lint` (no new warnings), with the full suite also run against a freshly bootstrapped + migrated scratch DB. No migration in this task.

## Risks

- **This is the largest backend change of the sprint for matching**, and Discover is in the demo. Mitigations: the v5-equivalence test in step 3 (same scores for the old factors), step-by-step commits, and Discover's response shape kept.
- **D6KELE-66 is unassigned** and waits on D1. Until someone owns it, the scores and reasons won't be visible on Discover for the demo.
- **Conflicts:** `aiAssistantController.js` (D6KELE-65, unassigned), `recommendationService.js` / `dashboardService.js` (Brock's D6KELE-58 per-section timeouts), `profile-matching.json` (PR #33, which this branch is based on). Small, separate hunks; I'll tell Brock which function changes.
- **Assistant reply history goes to Gemini (v5).** The partner reply (names, ages, genders) is stored in the conversation, and later turns send recent history to Gemini, which conflicts with AGENTS.md's "never send names or profile fields to the AI". This task doesn't change what the reply contains (it adds a %), so I'm not fixing it here. It goes in the report as a follow-up for the assistant's owner.
- **Availability semantics:** if any screen stores availability in the browser's zone instead of the profile's zone, overlaps will be off by the difference. Everything I found reads it in `default_time_zone`; I'll recheck `Schedule.tsx` while implementing step 2.
- **Performance:** scoring in JS loads every eligible candidate (as Discover already does). That's fine for hundreds of users. The fixed query count is the guard (AC7). Pagination isn't needed today (Discover has no limit).

## Changes during implementation

1. **Performance: zone conversions are cached per request.** The first version of step 5 made Discover ~10× slower on 201 candidates (median 15.5 ms → 145 ms). `Intl`-based zone conversion ran several times per availability slot, and the viewer's slots were recomputed for every pair. Now `weeklyIntervals` takes a per-request cache (zone + date + time → instant, and weekday → local date), and `findMatches` computes each user's weekly intervals once (`week`, which `scorePair` uses when present). Result: the same median as v5 (see Results).
2. **`findMatches` uses the mysql2 `pool`, not Sequelize**, because the two read DATETIMEs differently (the pool in the server's local zone, Sequelize as UTC): switching would have shifted Discover's `createdAt`/`updatedAt` by the server's offset. Because rule 5 now reaches the pool, `recommendationService.db.test.js` closes it in `after` (its process otherwise never exited).
3. **Cooldown compared with `NOW()`**, not a bound `at`: `blockedUntil` is written with the DB clock (`DATE_ADD(NOW(), …)`), so comparing with the DB clock avoids time-zone skew. `at` is only used for the availability week.
4. **`'24:00'` end times** (valid in MySQL `TIME`) are read as the next midnight. The Schedule grid only produces whole hours 09:00–21:00, so this is defensive.
5. **The fallback reason needs a native language.** A candidate with no `native_language` and no other reason gets `reasons: []`. D6KELE-66's AC3 already makes the card handle a missing/empty `reasons`.
6. **The MCP tool description** (`mcp/server.js`) now says criteria put partners "first" instead of "filter".
7. Found while testing (not changed): the dump's `FriendsModel` has no `createdAt`/`updatedAt` columns, although `schema.mysql.sql` lists them. The Schedule page shows a partner's availability without converting between the two users' time zones.

## Results

Run 2026-11-07 on macOS, Node 22, MySQL 8 (Docker).

- **Full suite on a freshly bootstrapped + migrated scratch DB** (`lm_scratch_028`: dump import + `npm run migrate`, 13 migrations incl. 32 from PR #33): **594 tests, 593 pass, 0 fail, 1 skipped** (the existing identity-guard case that needs two unrelated profiles, which the fresh sample data doesn't have).
- On the local dev DB: one full run failed `questRewards` "a team quest adds its XP to the team once" (500), which passed 3/3 alone and in two more full runs (594/594): the known flaky test, **D6KELE-56**.
- `npm run check:syntax`: 212/212 files OK. `npm run lint`: no errors or warnings.
- **New/changed tests:** `matchingService.test.js` (weights 5, overlap 9, scoring 12 incl. a 500-pair equivalence check against the v5 SQL formula, criteria re-rank 1), `matchingService.db.test.js` (10: eligibility, batching, filters/paging, a fixed 4 queries, the assistant tool's same scores, rule 5's name and its failure path), `discoverUsers.http.test.js` (5), `recommendationService.test.js` (+1), `preferredPartnerGender.http.test.js` (+1 assertion: no `weights` in the options response).
- **Discover timing (AC7)**, 201 synthetic candidates with interests and 9 availability slots each, 30 requests after 5 warm-ups: v5 median 15.5 ms (p90 16.3); task 028 first version 145 ms; **final 15.2–15.9 ms (p90 16.3–17.9)**.
- Not applicable: no frontend change (Discover UI is D6KELE-66) and no migration.
