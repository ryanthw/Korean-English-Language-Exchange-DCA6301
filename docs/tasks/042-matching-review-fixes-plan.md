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

## Self re-review fixes (2026-11-11)

A second review of PR #50 (`/code-review`, plus checking each finding against the code). D6KELE-66 (Discover score/reason cards) was dropped by the team on 2026-11-11.

| # | Finding | Fix |
|---|---|---|
| S1 | The assistant read the language fit from `reasons`, which `scorePair` only adds when the factor earns points; the config accepts a weight of 0, so `languageOneWay: 0` would drop every one-way fit (and `languageSwap: 0` every swap) | `languageFit(viewer, candidate)` in `matchingService` decides the fit from the languages; `scorePair` uses it too. `languageFitGroups(viewer, matches)` (one pass) replaces the tool's `languageFitFirst` |
| S2 | The dashboard's find-partner card (rule 5) still named the top **score**, so it could name a same-language partner (the bug this PR fixes in the assistant) | The card names the top language fit, swaps first (`languageFitGroups`). Approved by the ticket owner as part of the same fix |
| S3 | Re-ranking the assistant's criteria inside each language group could leave a requested zodiac/MBTI off the list (plan 028 D6 and the tool description say they come first) | Criteria re-rank the whole language-fit list; the sort is stable, so swaps stay first within each criteria group |
| S4 | MySQL `TRIM()` removes only spaces, so a tab/newline-only native language passed the filter and could get `reasons: []` | `up.native_language REGEXP '[^[:space:]]'` (also excludes NULL) |
| S5 | The tool's catch-all returned `details: error.message` | Removed (logged only), as in Discover's 500 |
| S6 | A score-equality assertion fell back to comparing a value with itself; the `swapweak` check assumed the dev DB has fewer than 10 other swaps | Fixed: the assertion requires the match to be found; the group check runs on this file's users via `languageFitGroups` |
| D6KELE-66 | Anything built only for the dropped Discover cards? | Nothing to remove. `score` and `reasons` on Discover are what D6KELE-30 AC3 and the DDD ("explains each match score") require, the assistant prints the score, and `matchScore` predates task 028. Only the docs claimed a UI renders the reasons; matching.md now says no UI shows them |

Not changed (noted): with an incomplete viewer profile (no target language), the assistant now finds no language fits and says it couldn't find partners, rather than suggesting score-ranked ones. Discover returns 403 `PROFILE_INCOMPLETE` in that case; a matching message in the assistant is a possible follow-up. `matchingWeightsConfig.test.js` relies on `node --test` running each file in its own process (the default).

### Results (2026-11-11)

- New/changed tests: `languageFit` and `languageFitGroups` (including a weight of 0) in `matchingService.test.js`; in `matchingService.db.test.js` the dashboard card skips a same-language top match (`viewer2`), criteria lead across both groups (a Taurus one-way fit), a tab/newline native language is excluded.
- Each new fix reverted on its own fails a test: dashboard by score (1), criteria per group (1), the old `TRIM` filter (3), fit from reasons with a 0 weight (2).

- `npm run verify` 596/596. `npm run lint` clean. Full `npm test` with `DB_HOST`: 763/763.
