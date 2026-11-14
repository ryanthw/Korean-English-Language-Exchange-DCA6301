# Task 042 — Matching review fixes (follow-up to PR #34, D6KELE-30)

**Jira:** D6KELE-30 (follow-up). PR #34 (task 028) was merged on 2026-11-11 before Davis's review (changes requested at `c17aa48`, 2026-11-09) was addressed. This task makes those fixes.

**Refs:** `docs/features/matching.md`, `docs/api.md` (Discover), `docs/security.md` (public profile fields), `docs/tasks/028-matching-service-plan.md` (D3, D5).

## Scope

1. **Blocking: the AI Assistant suggests partners with no language fit.** Learning goal (40) and communication style (40) together outweigh a language swap (50), so same-language candidates can fill the assistant's top 10 and push out real swap partners. In `mcp/tools/partnerMatching.js` only, keep candidates with a `languageSwap` or `languageOneWay` reason, swaps first, scores unchanged. Add the review's scenario as a DB test and correct plan 028 D5.
2. **Discover returns every candidate's email.** Remove `ua.email` from the candidate columns, and from the `search` filter (otherwise `search` would confirm whether an address belongs to a user). The frontend reads neither.
3. **AC3: some rows have `reasons: []`.** A candidate with no native language and nothing in common gets no reason. Exclude profiles with no native language from the candidates (they can't do an exchange), which also guarantees the `speaks` fallback reason.
4. **Nits:** test that the live weights come from `profile-matching.json` (the file's values equal the defaults, so the existing equality check can't catch "ignored the file"); Discover's 500 returns only `{ message }`, not `error.message`.

## Out of scope

- Requiring a language fit on Discover (v5 behavior; open team question).
- D6KELE-66 (Discover score/reason cards): dropped by the team on 2026-11-11.

## Acceptance

- The assistant never returns a candidate without `languageSwap`/`languageOneWay`; swaps come before one-way fits; scores equal Discover's (DB test, including a same-language candidate that outscores a swap).
- Discover rows have no `email`; `search` by email finds nobody (DB + HTTP tests).
- Profiles with an empty native language are never candidates; every row has at least one reason.
- Changing the loaded config's weights changes `MATCHING_WEIGHTS` and `scorePair` (unit test).
- Discover's 500 body is `{ message: 'Error discovering users' }` (HTTP test).
- `npm run verify`, `npm run lint`, and the DB tests pass.
