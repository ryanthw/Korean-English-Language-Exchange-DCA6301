# Task 045: Client review of the tutor's Korean content (D6KELE-64)

**Jira:** [D6KELE-64](https://dca-6301.atlassian.net/browse/D6KELE-64) · **Epic:** D6KELE-2 · **Owner:** Davis · **Blocks:** D6KELE-68 (end of Sprint 2 deployment)

## Goal

Get Dr. Kim's sign-off on everything Korean the AI Tutor says or shows, and ship his edits to production before the final demo. Today the content is marked **draft**.

## Refs

- Team decision 2026-10-11: Dr. Kim reviews the Korean `systemPrompt`s and the tutor's Korean behavior before release.
- [research/tutor-scenarios.md](../research/tutor-scenarios.md) section 7 "Client review" (owner: Davis).
- [security.md](../security.md) → "Notices" (Korean drafts pending review).
- [research/llm-options.md](../research/llm-options.md) section 7, D2 and D3.
- Task 026 (D6KELE-12, PR #31): the data files, `31seed-TutorScenario.cjs`, and the tests that compare the data with the doc word for word.

## In scope

1. **Review meeting** with Dr. Kim, in the order of tutor-scenarios.md 7.1:
   - persona name and avatar (recommended Nuri / 누리, section 1);
   - every **[KO draft]** text: the Korean scenario `systemPrompt`s (section 3), the Korean language notes (2.4a), the free-conversation prompt (section 4);
   - a live demo of the tutor's Korean behavior (corrections, level adaptation, "I don't understand");
   - the Korean UI notices in security.md (AI Tutor first visit, before first mic use);
   - **D2:** can users be under 18? If yes, stop and tell the team;
   - **D3:** add "may be reviewed to improve Google's services" to the tutor notice (recommended: yes).
2. **Apply the edits** so they reach production through `npm run migrate`:
   - edit tutor-scenarios.md (the source of truth), then regenerate `GG/Backend/src/data/tutorScenarios.cjs` and `src/data/tutorPromptText.js`;
   - add migration `35update-TutorScenario-prompts.cjs` that reruns the scenario upsert, with a `down`;
   - update the security.md notice copy (D3) and tell the D6KELE-15 / D6KELE-31 owners the final copy;
   - record the review (date, what changed, open items) in tutor-scenarios.md section 7, and change the doc's status from draft.

## Out of scope

UI that shows the notices (D6KELE-15, D6KELE-31). Model choice (D6KELE-8 / D6KELE-27). New scenarios (ask the team first). The avatar asset.

## Acceptance criteria

1. The review is recorded in tutor-scenarios.md section 7 with a date, and the doc is no longer marked draft (or the open items are listed).
2. Prompt edits are in the data files and a new migration. It applies on a freshly bootstrapped DB, and `down` works (undo by name).
3. D2 and D3 are answered in llm-options.md section 7.
4. `cd GG/Backend && npm run verify && npm run lint` pass with no new warnings. The new migration runs on a freshly bootstrapped DB and `down` works.
