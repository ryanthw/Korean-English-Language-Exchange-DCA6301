# Task 081: Test the AI tutor and voice end-to-end across browsers and improve if necessary (D6KELE-67)

**Jira:** [D6KELE-67](https://dca-6301.atlassian.net/browse/D6KELE-67) (Task, Test/Experience) · **Epic:** [D6KELE-33](https://dca-6301.atlassian.net/browse/D6KELE-33) · **Owner:** Daniel Lim · **Reporter:** Ryan Walker · **Blocked by (all Done):** D6KELE-31, D6KELE-63 · **Blocks:** D6KELE-68 (Done)

This file copies the Jira ticket so the repo has the scope. Jira is the source if they ever disagree.

**Refs:** IP Feature 1 (Voice) AC1–AC6, Feature 2 (AI Tutor) US1 AC1–AC8 and US2 AC1–AC4 · `docs/features/ai-tutor.md` and `docs/features/voice.md` → Acceptance · `docs/security.md`

**Goal:** One person checks the whole tutor and voice experience, as a learner would, against every Iteration Plan acceptance criterion, on the browsers and phones we'll demo on. The feature tickets test their own parts; this ticket tests the whole thing together. It's the tutor/voice counterpart of D6KELE-34 to D6KELE-37.

## In scope

- A reusable manual test script, `docs/qa/tutor-voice-test-plan.md`, with one row per IP acceptance criterion (F1 AC1–6, F2 US1 AC1–8, US2 AC1–4), each with steps and the expected result. It includes:
  - scenario and free sessions in **both** target languages (one Korean-target and one English-target account), 10+ turns, "I don't understand" in both languages, an off-topic or inappropriate request, and mixed KO/EN voice input;
  - inline corrections (grammar, word choice, spelling; no spelling notes for voice), End session → recap, reopening history, the vocabulary page, save history off, delete session;
  - XP: +2 per message, a +10 bonus at ≥ 5 messages, and the dashboard updates (words learned, streak, the "Practice with the AI Tutor" card);
  - limits and errors: the 51st message → a friendly 429 (lower `AI_DAILY_TUTOR_MESSAGES` locally to test), and a removed Gemini key → 503 with retry;
  - security: logged out → 401; another user's session id → 403 (curl or a second browser); DevTools Network shows **no audio** and no `systemPrompt` in any response;
  - latency: typed reply ≤ 3 s, end of speech → spoken reply ≈ 5 s (record the numbers);
  - **browser matrix:** Chrome, Edge and Safari desktop; Safari iOS; Chrome Android; Firefox (typing only, mic disabled with an explanation). EN and KO UI at 360 px.
- A results table in the same file: pass/fail per row per browser, with date and build.
- **Improve:** fix small UX problems directly (copy, spacing, a missing `t()`; at most about half a day each) on a `task/<NNN>-tutor-qa` branch. Anything bigger becomes a **Bug** linked to the owning ticket (D6KELE-15, D6KELE-63, D6KELE-31, D6KELE-32, …). No new features.

## Out of scope

Automated tests (each feature ticket owns them), LLM quality grading (D6KELE-27), and the production smoke test (final deployment ticket).

## Acceptance criteria

1. The test plan is merged, with every IP acceptance criterion above mapped to at least one test row.
2. A full run is recorded with results per browser and device, plus measured latencies.
3. Every failure is fixed or filed as a linked Bug. Demo-blocking bugs are flagged to the team.
