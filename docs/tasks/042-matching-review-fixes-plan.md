# Plan — Task 042: matching review fixes

Status: **decisions made by the ticket owner, Ryan Walker, 2026-11-11 (all as recommended).** PR #34 was already merged, so this is a follow-up PR.

## Decisions

| # | Question | Options | Decision |
|---|---|---|---|
| E1 | Discover's `email` | (a) Remove it from the response **and** from `search`. (b) Response only. (c) Correct the docs and open a ticket | **(a).** security.md says email is never public; the frontend reads neither; `search` on email would still let anyone test whether an address is registered |
| E2 | AC3: candidates with no native language get `reasons: []` | (a) Exclude profiles with no native language. (b) Weaken api.md's "at least one". (c) A new generic fallback key | **(a).** They can't do an exchange anyway, and it needs no contract change. Applies to every caller (Discover, assistant, dashboard top match) |
| E3 | Language fit on Discover; D6KELE-66 | Leave both out | **Out of scope.** Discover keeps v5's ranking (open team question). D6KELE-66 is dropped |
| E4 | Assistant order inside the language groups | Score order, with the zodiac/MBTI criteria re-ranking inside each group | Implementation detail, consistent with 028 D6 |

## Changes

- `Service/matchingService.js`: `ELIGIBLE_SQL` requires a non-blank `native_language`; `CANDIDATE_COLUMNS` drops `ua.email`; `filterSql`'s `search` matches names only.
- `mcp/tools/partnerMatching.js`: new exported `languageFitFirst(matches)` → `[swaps, oneWay]`; the tool re-ranks each group by criteria, then takes 10. `totalMatches` counts language fits.
- `controller/APIController.js` `getDiscoverUsers`: 500 body `{ message }` only (the error is logged).
- Docs: api.md, matching.md (Implemented: candidates, assistant, D6KELE-66 dropped), security.md, plan 028 D5 corrected.

## Tests

- `matchingService.test.js`: `languageFitFirst` grouping and order.
- `matchingWeightsConfig.test.js` (new, own process): changes the loaded config before `matchingService` is imported; `MATCHING_WEIGHTS` and `scorePair` follow it.
- `matchingService.db.test.js`: no-native and blank-native profiles excluded; no `email` in rows; `search` by email finds nobody, by name still works; the review scenario (same-language candidates sharing style, MBTI and zodiac outscore a weak swap) holds on Discover, but the assistant returns only language fits, swaps before one-way; AC1 test now compares `totalMatches` with the language-fit count.
- `discoverUsers.http.test.js`: no `email` field; a failing query gives a 500 with only `{ message }`.

## Results (2026-11-11)

- `npm run verify` 594/594 (no DB). `npm run lint` clean.
- `DB_HOST=127.0.0.1`: `matchingService.db.test.js` + `discoverUsers.http.test.js` 18/18 before the 500 test, then `discoverUsers.http.test.js` 6/6.
- Each fix reverted on its own makes a test fail: assistant filter (2 failures), ignoring the config (1), no native-language filter (2), email back in the columns (2), email back in `search` (1).
- Full `npm test` with `DB_HOST`: 758/759 and 757/759 in two runs. The failures are `tutor.http.test.js` (counts the 7 Korean scenarios while `tutorTables.db.test.js` adds one in parallel) and `questRewards.http.test.js` (fixed by PR #42); both pass alone, with and without this change.
