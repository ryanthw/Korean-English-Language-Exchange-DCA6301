# Feature: AI Chatbot Tutor (capstone)

Requirement R-05, Iteration Plan Feature 2 (User Stories 1 and 2).

> **US1:** As a language learner, I want to have a natural conversation with an AI tutor in my target language when none of my friends are online, so that I can keep practicing speaking whenever I want.
> **US2:** As a language learner, I want the tutor to correct my mistakes and summarize what I learned, so that practicing with it actually improves my language skills.

Sources: DDD Table 2, Figure 6, the "sending a message to the AI Tutor" example. Data: [data-model.md](../data-model.md). Endpoints: [api.md](../api.md). Security: [security.md](../security.md). Content (persona, scenario prompts, summary format, open questions G1–G12): [research/tutor-scenarios.md](../research/tutor-scenarios.md) (D6KELE-29; reviewed by Dr. Kim 2026-11-13, D6KELE-64: section 7 there).

## Purpose

Let learners practice a natural conversation in their target language **when no human partner is available** (e.g., across the 13-hour time difference). This is a **tutor persona separate from the existing AI Assistant** (`AIAssistant.tsx` / `aiAssistantController.js`). Don't merge them, and don't reuse `AIChats`.

## Behavior

0. **Entry point.** "AI Tutor" is in the main menu, reachable from any page (IP US1 AC1). The screen has a friendly tutor persona (name + avatar; copy reviewed by Dr. Kim).
1. **Choose a mode.** The learner picks a role-play scenario (filtered to their `target_language`, grouped by difficulty) or "Free conversation" (`scenarioId = null`).
2. **Start a session.** The server copies `target_language` and `target_language_proficiency` from `UserProfile` into the session. The tutor sends an opening line in character.
3. **Each learner turn returns, in one response:** the tutor's in-character reply (mainly in the target language, pitched at the session's proficiency, usually ending with a follow-up question to keep the conversation going), `correctedText` for the learner's message (`null` if correct), a `feedback[]` list of specific notes written in the learner's **native** language, `newVocabulary[]`, and `xpEarned`.
4. **Context:** the tutor remembers the whole session. The server sends Gemini the scenario `systemPrompt`, target language + level, and the **last 12 turns** plus a short running summary of older turns (team decision 2026-10-11). Store the running summary on the session in `TutorSession.contextSummary` (G4, task 026); `TutorSession.summary` is only the end-of-session recap. The server asks the model for a new summary on every turn once the session has 12 or more stored messages (G11, task 026 D6).
5. **XP (team decision 2026-10-11):** **2 XP per learner message**, credited when the message is answered. **+10 XP** when a session with **≥ 5 learner messages** is ended. Tutor XP is **capped at 100 per user per local day** (`UserDailyActivity`). XP goes to `useraccount.xp` through the existing XP/level logic (`game-runtime.json` `xpPerLevel`). Put the values in `game-runtime.json` (`tutorXpPerMessage`, `tutorSessionBonusXp`, `tutorSessionBonusMinMessages`, `tutorDailyXpCap`), not in code.
6. **End session:** an AI-written summary with **new vocabulary (with translations), the learner's most common mistakes, and one or two tips** (IP US2 AC2). The session bonus is applied, and `UserDailyActivity` is updated. Sessions and summaries can be reopened from history (IP US2 AC3).
7. **History:** learners can view past sessions, turn off `saveHistory` (messages deleted at session end, counts kept), and delete sessions.
8. **Tutor rules (in every system prompt, server-side):**
   - Stay in the chosen scenario's role until the learner ends the session or picks another scenario (IP US1 AC5).
   - If the learner says they don't understand (in either language), simplify or rephrase (IP US1 AC4).
   - Decline inappropriate or off-topic requests politely and steer back to language practice. Never claim to be human (IP US1 AC8).
   - Corrections (`grammar`, `vocabulary` = word choice, `spelling`) are returned as structured feedback and shown as a **highlighted note** on the learner's message. The reply itself carries on the conversation normally (IP US2 AC1).
   - The tutor has **no tools**: it never schedules, matches partners, or triggers any AI Assistant function (IP US1 AC2).
9. **Vocabulary:** new terms are upserted into `TutorVocabulary` (`timesSeen++`). `mastered = true` when the model reports the learner used the term correctly in a later turn **and** the term is in the learner's message (ignoring case; a Korean dictionary-form verb or adjective matches by its stem, e.g. 먹다 → 먹었어요). Terms are matched with the table's case- and accent-insensitive collation, the same one its unique key uses, so `cafe` and `café` are one row.

## LLM Gateway contract (server)

The tutor's system instruction is built by `src/Service/tutorPrompts.js` (`buildSystemPrompt`) from the text in `src/data/tutorPromptText.js` and the scenario's `systemPrompt`, both copied from research/tutor-scenarios.md (tests check they stay in sync). `src/Service/tutorService.js` runs sessions and messages (task 026, D6KELE-12), plus vocabulary, end of session, the recap and the bonus XP (task 031, D6KELE-32).

`src/Service/llmGateway.js` (task 025, D6KELE-8). This is the only module importing `@google/genai` (a test enforces it). Callers use the default export `llmGateway` (tests stub its methods). `createLlmGateway({ client, env, … })` builds one with a fake client for the gateway's own tests.

- **`generateTutorTurn({ systemPrompt, targetLanguage, level, nativeLanguage, history, contextSummary, summarizeOlder, inputMode, userText })`** → `{ reply, correctedText, feedback, newVocabulary, usedVocabulary, contextSummary, tokenCount, model }`
  - `systemPrompt` is the **finished** system instruction (shared rules + scenario + level row + language notes), built by `tutorService` (D6KELE-12) from research/tutor-scenarios.md. `targetLanguage`, `level` and `nativeLanguage` are already in it and aren't sent again.
  - The gateway appends only trusted control lines: `INPUT MODE: text|voice` (G12), and `SUMMARIZE OLDER TURNS …` when `summarizeOlder` is true (G11).
  - `history`: `[{ role: 'user' | 'assistant', content }]`, oldest first (`TutorMessage` rows). Only `role` and `content` are read, and only the last 12 are sent.
  - `contextSummary` (the stored running summary, or `null`) is sent as a labelled user-role message before the history, never in the system instruction.
  - `userText` is the learner's message, always sent as the last user turn. Pass `null` at session start to get the tutor's opening line. That call returns no corrections.
  - Output:
    - `feedback`: at most 3 items `{ type: 'grammar' | 'vocabulary' | 'spelling', original, suggestion, note }`. `spelling` items are removed for voice turns.
    - `newVocabulary`: at most 3 items `{ term, translation }`.
    - `usedVocabulary`: earlier terms the learner used correctly, `string[]` (G3, for `mastered`).
    - `contextSummary`: the updated running summary, only when `summarizeOlder` was true, otherwise `null`.
    - `tokenCount`: Gemini's `totalTokenCount`, including a retried attempt, for `TutorMessage.tokenCount`.
    - `model`: the model that answered.
- **`generateSessionSummary({ targetLanguage, level, nativeLanguage, feedbackItems })`** → `{ commonMistakes, tips, tokenCount, model }`. This is only the AI-written part of the recap (tutor-scenarios.md 5.1). The gateway holds the 5.3 instruction and sends only `type, original, suggestion, note` of each feedback item. `tutorService.endSession` builds the rest of the recap from the database and makes no call for an empty session (G7) or a session with no corrections. If the call can't run (the daily limit, or an `LlmError`), the session still ends with the fixed tip. A successful call counts toward `aiOtherCalls` as soon as it returns, even if a simultaneous `/end` saves first.
- **`generateJournalFeedback({ text, targetLanguage, nativeLanguage, level })`** → `{ correctedText, feedback, overallComment, tokenCount, model }`, for the Daily Journal (writing-journal.md → "LLM Gateway contract", task 061). The entry is the only user turn, and `tutorPrompts.buildJournalInstruction` builds the system instruction. `feedback` has at most 5 items. `correctedText` is `null` when the model returns the entry unchanged.
- Uses Gemini **structured JSON output** (`responseJsonSchema`, generated from the zod schemas). Validates the parsed result with zod. Invalid, empty or blocked output is retried once, then the call fails with 503 `AI_UNAVAILABLE`.
- **Models:** `GEMINI_MODEL` (default `gemini-3.5-flash-lite`), then `GEMINI_FALLBACK_MODEL` (default `gemini-3.1-flash-lite`), which has its own quota (research/llm-options.md sections 3–4).
- **Time budget:** 20 s for the whole call, including retries and the fallback (10 s until D6KELE-124: the fallback model sometimes took about 15 s). Each attempt is aborted when the budget runs out. A timeout → 503 `AI_UNAVAILABLE`, with no fallback.
- **Gemini errors:**
  - Per-minute 429: retry once on the same model if Google's `RetryInfo` asks for ≤ 2 s and that fits the budget. Otherwise use the fallback.
  - Per-day 429: use the fallback.
  - 5xx (overloaded): use the fallback.
  - Every model out of quota: 429 `RATE_LIMITED` with `scope: "service"` and `retryAfterSeconds`. That's the shortest wait across the models: Google's retry delay for per-minute limits, or the time until midnight Pacific for daily limits (60 s if Google doesn't say).
  - Rejected key, missing key or any other error: 503 `AI_UNAVAILABLE`, and the server log names the problem.
- **Errors are thrown as `LlmError`** `{ code, status, message, retryAfterSeconds?, scope? }`. Controllers turn them into the api.md error body. The server starts without a key: the Gemini client is created on the first call.

## Non-functional requirements

| Requirement | Target |
|---|---|
| Reply latency (server receives message → response sent) | **≤ 3 s** typical (DDD Table 2) |
| Cost | Gemini free tier only. Per user per day: **50 tutor messages** and **20 other AI calls** (assistant, translator, session start/end). Configurable via `AI_DAILY_TUTOR_MESSAGES` / `AI_DAILY_OTHER_CALLS`. Revisit after measuring real usage |
| Privacy | Only conversation text + scenario + language/level go to Gemini (security.md) |
| i18n | All UI strings through the existing EN/KO translation helper (`LanguageContext`). `targetLanguage` is a parameter, never hard-coded to Korean |

## Team decisions (2026-10-11)

- **Endpoints:** the full tutor endpoint set in api.md is approved.
- **XP:** 2 per message + 10 per completed session (≥ 5 messages), capped at 100 tutor XP per day.
- **Context:** last 12 turns + running summary.
- **Starter scenarios** (each for both target languages): Ordering at a café (Beginner), Asking for directions (Beginner), Meeting a new friend (Beginner; from the Iteration Plan), Making weekend plans with a friend (Beginner), Shopping & bargaining (Intermediate), Campus life / class small talk (Intermediate), Job interview (Advanced).
- **Korean review:** Dr. Kim (client) reviews the Korean `systemPrompt`s and the tutor's Korean behavior before release.
- **Feedback types:** `grammar`, `vocabulary`, `spelling`.
- **Daily AI limits:** 50 tutor messages + 20 other AI calls per user per day (env-configurable).

## Acceptance (feature level)

Each Iteration Plan acceptance criterion maps to behavior above: US1 AC1→0, AC2→Purpose + rule "no tools", AC3→3, AC4→3 + "simplify", AC5→1 + "stay in role", AC6→4, AC7→NFR latency, AC8→"decline"; US2 AC1→3 + "highlighted note", AC2→6, AC3→6/7, AC4→9.

- A learner with a complete profile can start a scenario or a free session, exchange ≥ 10 turns with corrections shown inline, end the session and see a summary. The session then appears in history.
- Another logged-in user gets 403 on that session's endpoints. A logged-out client gets 401.
- `systemPrompt`, names and emails never appear in any API response or Gemini request (verified by a test on the gateway call arguments).
- With `saveHistory=false`, no `TutorMessage` rows remain after the session ends, and the counts are kept.
