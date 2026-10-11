# Feature: AI Chatbot Tutor (capstone)

Requirement R-05, Iteration Plan Feature 2. Sources: DDD Table 2, Figure 6, the "sending a message to the AI Tutor" example. Data: [data-model.md](../data-model.md). Endpoints: [api.md](../api.md). Security: [security.md](../security.md).

## Purpose

Let learners practice a natural conversation in their target language **when no human partner is available** (e.g., across the 13-hour time difference). This is a **tutor persona separate from the existing AI Assistant** (`AIAssistant.tsx` / `aiAssistantController.js`). Don't merge them, and don't reuse `AIChats`.

## Behavior

1. **Choose a mode.** The learner picks a role-play scenario (filtered to their `target_language`, grouped by difficulty) or "Free conversation" (`scenarioId = null`).
2. **Start a session.** The server copies `target_language` and `target_language_proficiency` from `UserProfile` into the session. The tutor sends an opening line in character.
3. **Each learner turn returns, in one response:** the tutor's in-character reply (in the target language, pitched at the session's proficiency), `correctedText` for the learner's message (`null` if correct), a `feedback[]` list of specific notes written in the learner's **native** language, `newVocabulary[]`, and `xpEarned`.
4. **Context:** the tutor remembers the whole session. The server sends Gemini the scenario `systemPrompt`, target language + level, and the **last 12 turns** plus a short running summary of older turns (team decision 2026-10-11). Store the running summary on the session (`TutorSession.summary` is reused at the end for the recap).
5. **XP (team decision 2026-10-11):** **2 XP per learner message**, credited when the message is answered. **+10 XP** when a session with **≥ 5 learner messages** is ended. Tutor XP is **capped at 100 per user per local day** (`UserDailyActivity`). XP goes to `useraccount.xp` through the existing XP/level logic (`game-runtime.json` `xpPerLevel`). Put the values in `game-runtime.json` (`tutorXpPerMessage`, `tutorSessionBonusXp`, `tutorSessionBonusMinMessages`, `tutorDailyXpCap`), not in code.
6. **End session:** an AI-written `summary` (what was practiced, top 3 corrections, new words). The session bonus is applied, and `UserDailyActivity` is updated.
7. **History:** learners can view past sessions, turn off `saveHistory` (messages deleted at session end, counts kept), and delete sessions.
8. **Vocabulary:** new terms are upserted into `TutorVocabulary` (`timesSeen++`). `mastered = true` when the model reports the learner used the term correctly in a later turn.

## LLM Gateway contract (server)

`src/Service/llmGateway.js`. This is the only module importing `@google/generative-ai`.

- `generateTutorTurn({ systemPrompt, targetLanguage, level, nativeLanguage, history, userText })` → `{ reply, correctedText, feedback, newVocabulary, tokenCount }`
- Uses Gemini **structured JSON output** (response schema). Validate the parsed result with zod. On a parse failure, retry once, then return 503 `AI_UNAVAILABLE`.
- Model from `GEMINI_MODEL` (default `gemini-2.5-flash-lite`). Timeout ~10 s.
- Maps Gemini quota errors (HTTP 429 / `RESOURCE_EXHAUSTED`) to our 429 `RATE_LIMITED`.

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
- **Starter scenarios** (each for both target languages): Ordering at a café (Beginner), Asking for directions (Beginner), Making weekend plans with a friend (Beginner), Shopping & bargaining (Intermediate), Campus life / class small talk (Intermediate), Job interview (Advanced).
- **Korean review:** Dr. Kim (client) reviews the Korean `systemPrompt`s and the tutor's Korean behavior before release.
- **Feedback types:** `grammar`, `vocabulary`, `spelling`.
- **Daily AI limits:** 50 tutor messages + 20 other AI calls per user per day (env-configurable).

## Acceptance (feature level)

- A learner with a complete profile can start a scenario or a free session, exchange ≥ 10 turns with corrections shown inline, end the session and see a summary. The session then appears in history.
- Another logged-in user gets 403 on that session's endpoints. A logged-out client gets 401.
- `systemPrompt`, names and emails never appear in any API response or Gemini request (verified by a test on the gateway call arguments).
- With `saveHistory=false`, no `TutorMessage` rows remain after the session ends, and the counts are kept.
