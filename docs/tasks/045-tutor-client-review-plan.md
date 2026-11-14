# Plan: task 045, client review of the tutor's Korean content (D6KELE-64)

Spec: [045-tutor-client-review.md](045-tutor-client-review.md). **Status: plan approved by Davis 2026-11-13 (all recommendations). Dr. Kim reviewed the packet on 2026-11-13.**

## Outcome (2026-11-13)

- Dr. Kim approved every item (persona, 2.4a, titles and descriptions, opening lines, summary screen, Korean notices). **D2: no** (18+ only). **D3: no** (keep the notice as it is).
- **No text changed, so the migration was dropped.** The step 3 work (migration 35, the v1 snapshot, the `rows` option on `upsertTutorScenarios` and its DB test) was written and tested, then removed: it would have rewritten the 14 rows with the same text. AC2 is met trivially: the data files and the DB already hold the approved text. D3 (generator) and D5 (frontend copy) needed no work beyond review-status comments.
- Recorded in tutor-scenarios.md 7.2 and 7.3 (open items), llm-options.md D2/D3, security.md → Notices.
- Not reviewed, so left as drafts: the fixed Korean tip in tutor-scenarios.md 5.1 / `tutorService.js` (task 031, added after the packet), the tutor history labels and the dashboard strings (not in this ticket).

## Findings (origin/main @ 568b140)

- **The meeting hasn't happened.** tutor-scenarios.md 7 says "Meeting: not scheduled yet". The 7.2 feedback table is empty. Nothing in this ticket's "apply the edits" half can be written until Dr. Kim answers, and the answers can't be guessed.
- **Korean drafts:** tutor-scenarios.md has 20 `[KO draft]` markers: persona copy (section 1), 2.4a, the 7 Korean scenario prompts plus titles and descriptions (section 3), the Korean free-conversation prompt (section 4), the 4.1 example, and the summary screen labels (5.4).
- **Where each piece of text ships:**

  | Text | Shipped from | Reaches production by |
  |---|---|---|
  | Scenario titles, descriptions, `systemPrompt`s | `src/data/tutorScenarios.cjs` → `TutorScenario` rows | a migration (`31seed` upserts by slug) |
  | Shared rules, 2.4a/2.4b, level guide, free-conversation prompts, persona name in prompts ("You are Nuri") | `src/data/tutorPromptText.js` (server constants) | the code deploy, no migration |
  | Persona name, personality, greeting (screen) | `GG/Frontend/src/app/components/tutor/persona.ts` (merged in PR #49; its comment says "change it here and nowhere else") | the frontend build |
  | Tutor first-visit notice | `GG/Frontend/src/app/components/tutor/privacyNotice.ts` (merged) | the frontend build |
  | Mic notice | `voice/voiceMessages.ts` on `task/037-voice-ui` (PR #46, **not merged**) | PR #46 |
  | Summary screen labels (5.4) | frontend tutor summary screen | the frontend build |

- **No generator exists.** Both data files say "copied verbatim … (generated for task 026)", but there's no script in the repo. `tutorScenarios.test.js` and `tutorPrompts.test.js` fail if the data files differ from the doc, so hand edits are safe, just tedious.
- **Migration number:** 35 is free on `main` and on every remote `task/*` branch (checked 2026-11-13).
- `31seed`'s `down` deletes or deactivates the catalog. A content update's `down` must restore the **previous text** instead, so it needs a frozen copy of today's catalog.

## Decisions

| # | Question | Options | Recommendation |
|---|---|---|---|
| D1 | How to split the work, given the meeting isn't held yet | (a) One branch: do the prep now (packet, D4 tooling, migration skeleton), then apply Dr. Kim's edits and open one PR after the meeting. (b) Two PRs: a prep PR now (generator + migration), content PR after. (c) Wait and do everything after the meeting | **(a).** One PR matches the ACs. The migration is pointless without content, so it shouldn't ship alone |
| D2 | Review packet for Dr. Kim | (a) A short bilingual packet: every `[KO draft]` text in one place, numbered to match 7.2, with the 5 questions from 7.1 plus D2 and D3 and the proposed D3 copy. Sent before the meeting so he can mark it up. Shared as a doc (exports to Word/PDF), not committed. (b) Walk him through the Markdown on GitHub | **(a).** 900 lines of Markdown with English rules around the Korean is a hard read. A packet lets him review async if a meeting is hard to schedule (D8) |
| D3 | Regenerate the data files | (a) Add `GG/Backend/scripts/generate-tutor-content.cjs` that reads tutor-scenarios.md and rewrites both data files; `npm run tutor:generate`. (b) Hand-edit the data files; the existing tests catch drift | **(b)** if the edits are small (a few lines), **(a)** if he rewrites prompts. Decide after the meeting. Default to (b): no new tooling to review |
| D4 | The migration's `down` | (a) Freeze today's catalog as `src/data/tutorScenarios.v1.cjs`; `35update-TutorScenario-prompts` `up` upserts the current `TUTOR_SCENARIOS`, `down` upserts v1. (b) `down` is a no-op with a comment | **(a).** The ticket asks for a working `down`, and a no-op can't undo a bad edit |
| D5 | Frontend copy (persona.ts, privacyNotice.ts, summary labels) | (a) Change those string constants in this PR; tell the PR #46 owner the final mic notice copy. (b) Only tell the D6KELE-15 / -31 owners | **(a)** for the merged files. They're copy, not UI, and persona.ts names this ticket as the place to change it. PR #46 isn't merged, so its owner applies the mic copy |
| D6 | D3 notice copy (proposed, if Dr. Kim agrees) | EN: "Your conversations with the AI Tutor are processed by Google's Gemini AI and may be reviewed by people at Google to improve its services. Please don't share personal information such as your full name, phone number, or address." KO **[draft for Dr. Kim]**: "AI 튜터와의 대화는 Google의 Gemini AI가 처리하며, 서비스 개선을 위해 Google 직원이 검토할 수 있습니다. 실명, 전화번호, 주소 등 개인정보는 공유하지 마세요." | Use these as the packet's proposal. The AI Assistant variant gets the same added clause |
| D7 | D2 (under-18 users) | Ask Dr. Kim | If **yes**, stop, tell the team, and don't apply anything else until they re-plan (llm-options.md). If **no**, record "18+ only" in llm-options.md D2 and ask whether the sign-up needs an age statement (separate ticket; not in scope) |
| D8 | Dr. Kim can't meet before D6KELE-68 | (a) Async: email him the packet with a deadline, record his written answers. (b) Ship with draft markers and list the open items (AC1 allows this) | **(a)** first, **(b)** as fallback. Set the deadline a few days before D6KELE-68 |
| D9 | Do I draft the email to Dr. Kim? | (a) I draft it in Gmail (not sent) with the packet attached/linked. (b) You write it | **(a)**, you review and send |

## Steps

**Now (before the meeting):**

1. Build the review packet (D2): sections 1, 2.4a, 3 (KO rows), 4 (KO), 5.4 (KO labels), the two notices with the D6 proposal, and the questions (7.1 + D2 + D3).
2. Draft the email to Dr. Kim (D9). You schedule the meeting and send it.
3. Freeze today's catalog as `src/data/tutorScenarios.v1.cjs` and write the migration (D4), with its test, so only content changes remain.

**After the meeting (second stop: I'll show you the diff before committing):**

4. Fill in 7.2 with the date and decisions. Apply edits to tutor-scenarios.md; remove `[KO draft]` from approved text; change the doc status (or list open items).
5. Update the data files (D3), `persona.ts` / `privacyNotice.ts` / summary labels (D5), security.md notices, llm-options.md D2/D3.
6. Tell the PR #46 owner the final mic copy (Jira comment on D6KELE-31).

## Files

- New: `GG/Backend/src/migrations/35update-TutorScenario-prompts.cjs`, `GG/Backend/src/data/tutorScenarios.v1.cjs`, test `GG/Backend/test/tutorScenarioUpdate.db.test.js`.
- Changed: `docs/research/tutor-scenarios.md`, `docs/research/llm-options.md`, `docs/security.md`, `GG/Backend/src/data/tutorScenarios.cjs`, `GG/Backend/src/data/tutorPromptText.js`, `GG/Frontend/src/app/components/tutor/persona.ts`, `privacyNotice.ts`, summary screen labels.
- Maybe (D3a): `GG/Backend/scripts/generate-tutor-content.cjs`, `package.json` script.

## Tests

- Existing `tutorScenarios.test.js` / `tutorPrompts.test.js`: data files still match the edited doc word for word.
- New DB test: on a bootstrapped DB, migration 35 `up` writes the new text for all 14 slugs; `down` restores v1; rows used by a session keep their id.
- `npm run verify` and `npm run lint` (Docker, with and without a MySQL 8 DB); `npm run migrate` on a fresh DB, then undo by name.
- Frontend (if D5a): lint, build, tsc, and a 360 px EN/KO check of `/tutor` and the notice.

## Risks

- **Timing:** D6KELE-68 can't ship without this. Dr. Kim's availability is the critical path (D8).
- **D2 = yes** stops the release plan for the tutor (Gemini free-tier terms are 18+).
- **Persona rename** touches prompts, the screen and the docs. The avatar brief would need a new name label only.
- The 4.1 example and the summary JSON in 5.2 are tested against the doc. Any edit to them must be mirrored in the code that the tests compare.
