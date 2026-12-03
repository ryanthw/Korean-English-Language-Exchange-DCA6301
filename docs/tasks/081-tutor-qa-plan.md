# Plan: Task 081, AI tutor + voice end-to-end QA (D6KELE-67)

Status: **agent-proposed. The ticket owner, Daniel Lim, approved the plan and D1–D5 (all as recommended) on 2026-12-02. PR 1 (the test plan, AC1) is written. The run (AC2/AC3) is pending.**

Task: [081-tutor-qa.md](081-tutor-qa.md) · Jira: [D6KELE-67](https://dca-6301.atlassian.net/browse/D6KELE-67)

## What the agent can and can't do

This is a QA ticket. Its core (AC2) is a **person** using real browsers and phones with a live Gemini key, a microphone and speakers. The agent's machine has no MySQL or Docker, no browser automation, no phones and no Gemini key. So:

| Part | Who | Notes |
|---|---|---|
| AC1: write `docs/qa/tutor-voice-test-plan.md` (every IP AC → rows, browser matrix, results table) | **Agent** | Can be merged before any run, as the ticket says ("write the test script now") |
| Automated-coverage map: which rows CI already proves, with test names | **Agent** | Lets the manual run focus on what only a person can check |
| Read-only code review of the tutor/voice UI for small UX problems (missing `t()`, copy, spacing) | **Agent** | First sweep below |
| AC2: the full manual run (6 browsers/devices, EN/KO, 360 px, latencies) | **Person** | See D2/D3 |
| AC3: fix small failures, file the rest | **Agent** fixes and files from the run's notes; person re-checks | |

## Findings so far (`main` at the time of branching, read-only)

- **The IP acceptance text** (`docs/Iteration_Plan_DCA-6301.pdf`):
  - **Voice F1 AC1–6:** mic → transcribed and sent like typing; KO/EN by target language, with mixed input handled; transcript shown; replies read aloud in the right language and shown; same tutor logic, with corrections as text and not audio; speech end → spoken reply ≈ 5 s.
  - **Tutor US1 AC1–8:** reachable from the menu; separate from the AI Assistant (own persona and prompt, no tools); replies in the target language with follow-ups; level-matched, and simplifies on "I don't understand"; free or scenario, stays in role; whole-session context; replies start ≤ 3 s; declines inappropriate requests and doesn't claim to be human.
  - **Tutor US2 AC1–4:** inline highlighted corrections; end → summary (vocabulary with translations, common mistakes, 1–2 tips); history saved separately and reopenable; vocabulary stored as structured rows.
- **Automated coverage already in CI** (backend, MySQL):
  - `tutor.http.test.js`:
    - 401 on every route; 403 for another user's session; no `systemPrompt`, `contextSummary` or `userId` in responses (its `FORBIDDEN_KEYS`)
    - a 13-turn session (history window, running summary, corrections, XP); the 51st message → 429; the XP cap; the bonus at 5 messages (not at 4)
    - the recap (one gateway call, vocabulary limits); `saveHistory=false` removes messages but keeps counts; delete; vocabulary rows and mastery
  - `llmGateway.test.js`: 429/5xx classification.
  - Frontend Vitest: `voiceState`, `voiceUtils`.
  - **Not provable by CI, so a person must check:** LLM behavior (target language, level, simplifying, staying in role, declining), real speech recognition and TTS per browser, latency, the absence of audio in the Network tab, and visual/360 px/EN-KO checks.
- **UI language:** since task 073 (merged) the UI language follows the profile's **native** language. "EN and KO UI" therefore comes from the two test accounts themselves (native English → Korean target → English UI; native Korean → English target → Korean UI). The dev override `lm_lang_dev` exists for spot checks.
- **Latency instrumentation:** `useTutorVoice.ts` logs `[voice latency] { speechEndToReplyMs, speechEndToSpeakMs }` to the console in **dev builds only**. Production (phones) needs a stopwatch or screen recording. For typed replies, use DevTools Network → `POST /api/tutor/sessions/:id/messages`. Replies aren't streamed, so "start appearing" = the response arriving.
- **First UX sweep (read-only):**
  - No hard-coded user-visible strings found in `components/tutor/**` or `voice/**`; every match was code.
  - The nav has "AI Tutor" / "AI 튜터" → `/tutor` (US1 AC1).
  - No leftover `console.log`.
  - Nothing to fix yet. Real UX findings will come from the run.
- **Environment for phones:** the mic needs HTTPS except on `localhost`, so phones can't use a laptop's dev server over plain LAN HTTP.

## Decisions (ticket owner, 2026-12-02: all as recommended)

| # | Question | Options | Recommendation |
|---|---|---|---|
| D1 | How to split delivery | (a) **PR 1 now:** the test plan, coverage map and any agent-found fixes → merge (AC1). The run results go in a **second PR** on the same plan file (AC2/AC3), and the ticket stays In Progress until then. (b) One PR that waits until the whole run is done | **(a)**. The ticket says to write the script now, and a merged script lets anyone on the team run it |
| D2 | **Who runs it, on which devices** | The matrix needs Chrome, Edge and Safari desktop (**a Mac**), Safari **iOS**, Chrome **Android** and Firefox, plus a dev Gemini key and a local DB | **The ticket owner runs the desktop rows**, and teammates with an iPhone/Mac/Android run those columns. I'll name the needed devices in the PR so the team can claim columns. *(Your call, or a team call)* |
| D3 | Where phones and Safari run | (a) **Production** (`languagematchmaker.modlangs.gatech.edu`, HTTPS) with QA accounts, about 40 tutor messages total on the team's free Gemini key. (b) A free local HTTPS tunnel (e.g. a Cloudflare quick tunnel) to a dev machine. (c) Desktop browsers only | **(a)** for phone/Safari rows, **local** for everything that needs config changes (429 via `AI_DAILY_TUTOR_MESSAGES`, 503 via a removed key) or the dev latency log. Production use is light and uses `qa+…@example.com` accounts that we delete afterwards. *(Touches production, so it's your call)* |
| D4 | Test accounts | Two accounts per environment: **A**, native English → target Korean, level Beginner (EN UI); **B**, native Korean → target English, level Intermediate (KO UI). Plus a third (C) for the 403 cross-user check | As described |
| D5 | Fix threshold during the run | Fix on this branch if it's ≤ about half a day and doesn't change behavior or API (copy, spacing, `t()`, aria). Anything else → a Bug linked to the owning ticket (D6KELE-15 tutor backend, D6KELE-63 summary/history/vocabulary, D6KELE-31 voice UI, D6KELE-32 voice module). Flag demo-blocking ones in the team channel or on D6KELE-33 | As the ticket says |

## Test plan structure (`docs/qa/tutor-voice-test-plan.md`)

Same format as `docs/qa/signup-test-plan.md` and `matching-test-plan.md`:

1. **Setup:** environments (local / production per D3), accounts A/B/C (D4), how to lower `AI_DAILY_TUTOR_MESSAGES` and remove the key locally (and restore them), DevTools settings (Network: preserve log, filter `tutor`), 360 px, and how to record latency.
2. **Sections and rows** (ID, steps, expected, IP AC, automated test if any):
   - **A. Reach and sessions:** menu → tutor (US1 AC1); free and scenario sessions in both languages (US1 AC5); separate from the AI Assistant, with no tool actions (US1 AC2).
   - **B. Conversation quality** (person-judged): target language and follow-ups (US1 AC3); level match and "I don't understand" in KO and EN (US1 AC4); 10+ turns, then refer back to turn 1 (US1 AC6); an inappropriate request and "are you human?" (US1 AC8). Out of scope: grading quality (D6KELE-27). A row passes if the behavior is present.
   - **C. Corrections:** grammar, word choice and spelling typed → highlighted note and the conversation continues (US2 AC1); the same mistake spoken → the same note, not read aloud, and no spelling note for voice (F1 AC5).
   - **D. End, history, vocabulary:** End → summary with vocabulary, translations, mistakes and tips (US2 AC2); history list, reopen, separate from Assistant chats (US2 AC3); the vocabulary page and filters (US2 AC4); save history off; delete session.
   - **E. XP and dashboard:** +2 per message, +10 at ≥ 5, the dashboard's words learned, streak and tutor card.
   - **F. Voice:** mic → auto-send (F1 AC1); KO, EN and mixed input (F1 AC2); transcript bubble (F1 AC3); reply spoken in the right voice and shown (F1 AC4); speaker toggle and replay; latency ≈ 5 s (F1 AC6); a permission denied → message; Firefox → mic disabled with an explanation.
   - **G. Limits and errors:** the 51st message → friendly 429; no key → 503 with Retry; offline → error banner, and the draft is kept.
   - **H. Security and privacy:** 401 logged out; 403 cross-user (curl recipe); Network shows no audio upload and no `systemPrompt` or email in any tutor response; the privacy notice on first visit.
   - **I. Layout and language:** every screen at 360 px with account A (EN UI) and B (KO UI); no clipped or untranslated text.
3. **Browser matrix:** rows × {Chrome, Edge, Safari macOS, Safari iOS, Chrome Android, Firefox}, with "n/a" where a row doesn't apply (e.g. Firefox voice).
4. **Automated coverage:** each row that CI proves, with the test name. A person still spot-checks those once, but not per browser.
5. **Results:** a table per run (date, build or commit, environment, tester), cell values P/F/–, and a latency table (typed: 5 samples per browser, median; voice: 5 samples, median and max).
6. **Findings:** ID, row, browser, what happened, fixed (commit) or Bug key, demo-blocking yes/no.

## Files

| File | Change |
|---|---|
| `docs/qa/tutor-voice-test-plan.md` | New (AC1) |
| `docs/tasks/081-tutor-qa-plan.md` | This plan, plus Results after the run |
| UI files under `components/tutor/**` | Only small fixes found during the run (D5), each with lint, verify and EN/KO checks |

## Verification

- AC1: every one of the 18 IP ACs (F1 1–6, US1 1–8, US2 1–4) appears in at least one row's "IP AC" column. I'll include a checklist at the end of the plan that a reviewer can tick.
- For any code fix: `npm run lint`, `npm test`, `npm run verify` (no new type errors), and a re-check of the affected row.
- AC2/AC3 are recorded by whoever runs the plan (D2), in the Results section.

## Risks

- **Gemini quota:** a full run is about 80–120 tutor messages across accounts and browsers. That's within the free tier's daily limits, but split it over two days if the per-minute 429 appears. Those are expected and recorded, not failures.
- **Browser speech services** can differ by OS version and installed voices (e.g. no Korean TTS voice on some Android or Windows installs). Record the device/OS, and treat a missing voice as "n/a: no voice installed", not as an app failure, if the UI explains it (`isTtsSupported`).

## Results

### PR 1 (2026-12-02): test plan (AC1)

- `docs/qa/tutor-voice-test-plan.md`:
  - Sections A–I, 53 rows: reach and sessions, conversation behavior, corrections, end/history/vocabulary, XP and dashboard, voice, limits and errors, security and privacy, layout and language.
  - The browser/device matrix; section Z mapping rows to the CI tests that already prove them; and the **IP coverage checklist**, where all 18 criteria map to at least one row.
  - Empty Results (R1 runs, R2 latency) and Findings (S) tables.
- **Checked against the code:** every quoted UI string exists in `components/tutor/**` and `voice/voiceMessages.ts` (e.g. "You've practiced a lot today! Try again in …", "Microphone access is blocked. …"). The behaviors in the expected results match the code:
  - 429 `scope: "user"` hides Retry; a missing key → 503 `AI_UNAVAILABLE` (`llmGateway.js`)
  - nothing heard for 8 s → "Didn't catch that"; the dev-only `[voice latency]` log
  - session cookie `lm.sid`; endpoints as in `api.md`
- **Code fixes:** none. The first sweep found no hard-coded strings, leftover logs or missing nav entries. Fixes will come from the run (D5).

### Run (AC2/AC3)

Pending. Record it in the test plan's sections R and S, then summarize here.
