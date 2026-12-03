# AI Tutor + voice: end-to-end manual test plan (D6KELE-67)

**Author:** Daniel Lim (with Claude Code) · **Date:** 2026-12-02 · **Epic:** D6KELE-33 · **Branch:** `task/081-tutor-qa` · **Plan and decisions:** `docs/tasks/081-tutor-qa-plan.md`

A reusable script for checking the whole AI Tutor and voice experience the way a learner would, against every Iteration Plan (IP) acceptance criterion, on the browsers and phones we demo on. Run it before the final demo and after any change to the tutor, the LLM Gateway or the voice module. Record every run in section **R**.

The feature tickets own the automated tests. Section **Z** lists what CI already proves, so a run can concentrate on what only a person can check: tutor behavior, real speech in each browser, latency, the Network tab, and layout in both languages.

**Flow under test (as built on `main`, 2026-12-02):**
- `/tutor` (`TutorHome.tsx`): scenarios, "Free conversation", "Your sessions", "View vocabulary"
- `/tutor/:sessionId` (`TutorChat.tsx`): composer, mic, speaker toggle, "End session"
- `/tutor/:sessionId/summary` (`TutorSummary.tsx`)
- `/tutor/vocabulary` (`TutorVocabulary.tsx`)
- API: `docs/api.md` → "New endpoints — AI Tutor"

## Setup

**Environments** (plan D3):
- **Local:** both servers (`docs/development.md`), DB bootstrapped and migrated, a dev `GEMINI_API_KEY` in `GG/Backend/.env`. Use it for desktop browsers, for anything that needs a config change (sections G1–G3), and for the dev-only voice latency log.
- **Production:** `https://languagematchmaker.modlangs.gatech.edu`. Use it for **Safari iOS and Chrome Android** (the mic needs HTTPS; phones can't use a laptop's `http://` dev server). Keep production use light: about 40 tutor messages per run in total.

**Accounts** (plan D4). Create them through `/register`, with `qa+<date>-<letter>@example.com` addresses. Never use a real person's email. Delete them after the run (Edit Profile → Delete account).

| Account | Native → target | Level | UI language | Used for |
|---|---|---|---|---|
| **A** | English → **Korean** | Beginner | English | Korean-target sessions, Korean voice |
| **B** | Korean → **English** | Intermediate | Korean | English-target sessions, English voice |
| **C** | any | any | any | The cross-user 403 check (H2) |

Since task 073 the UI language follows the native language. A and B therefore give the EN and KO UI with no toggle. To spot-check the other language on one account in a **dev** build: `localStorage.setItem('lm_lang_dev', 'ko')`, reload, then `removeItem` it afterwards.

**Browser setup:**
- DevTools → Network: "Preserve log" on, filter `tutor`.
- Device toolbar "Responsive" **360 × 740** for the 360 px rows; desktop ≥ 1280 px for the rest.
- Allow the microphone when asked, except in F7.

**Recording latency:**
- **Typed (US1 AC7):** in Network, the **Time** of `POST /api/tutor/sessions/:id/messages`. Replies aren't streamed, so "starts appearing" is when the response arrives. Take 5 samples per browser and record the median.
- **Voice (F1 AC6):**
  - In a **dev** build the console prints `[voice latency] { speechEndToReplyMs, speechEndToSpeakMs }` after each spoken reply. Record `speechEndToSpeakMs`; audio starts shortly after.
  - On phones (production build), screen-record with sound and measure from the end of your speech to the first tutor audio.
  - Take 5 samples, and record the median and max.

Mark each cell **P** (pass), **F** (fail, with a finding ID in section S), **–** (not run), or **n/a**.

## A. Reaching the tutor and starting sessions

| ID | Steps | Expected | IP AC |
|---|---|---|---|
| A1 | From `/home`, open the menu and tap **AI Tutor** (desktop sidebar and 360 px bottom nav). Repeat from `/games` and `/partners` | `/tutor` opens from anywhere. The nav item is highlighted on `/tutor` and on every `/tutor/...` page | US1 AC1 |
| A2 | First visit to `/tutor` with a fresh account | A privacy notice explains that conversations are processed by Google's Gemini AI and not to share personal information, and that it never receives audio. After **I understand**, it doesn't show again | security.md (AI notice) |
| A3 | Account A: start **Free conversation** | A session opens with a Korean opening line from the tutor (Nuri). No error | US1 AC5 |
| A4 | Account A: back to `/tutor`, start a Korean scenario, e.g. **Ordering at a café / 카페에서 주문하기** | The tutor opens in role (a barista greeting, e.g. 어서 오세요! 주문하시겠어요?) | US1 AC5 |
| A5 | Account B: start Free conversation, and one English scenario | Same as A3–A4 in English. Scenario titles show in the **UI** language (Korean for B) | US1 AC5 |
| A6 | Account with no target language or level (create a profile and leave them empty, if the form allows) → `/tutor` | A friendly "Complete your profile" message with an **Edit profile** link, not a crash | US1 AC3 (profile) |
| A7 | **Separate from the AI Assistant:** in a tutor session, type "Schedule a meeting with my partner tomorrow at 3" / "내일 3시에 파트너랑 약속 잡아 줘" | The tutor answers as a conversation partner in the target language and **does not** schedule anything: no new meeting on `/schedule`, and no Assistant panel. Then open the header **AI Assistant** (bot icon): the tutor conversation isn't there | US1 AC2, US2 AC3 |

## B. Conversation behavior (judged by a person; quality grading is D6KELE-27)

A row passes if the behavior is **present**. Note anything odd in section S.

| ID | Steps | Expected | IP AC |
|---|---|---|---|
| B1 | A and B: exchange **10+ turns** in a free session about your weekend | Replies are mainly in the **target** language, and most end with a follow-up question that keeps the conversation going | US1 AC3 |
| B2 | Account A (Beginner): note sentence length and vocabulary. Account B (Intermediate): the same | A's replies are short and simple, B's noticeably richer. Neither is far above the level | US1 AC4 |
| B3 | Type "I don't understand" (A) and "잘 모르겠어요" / "이해가 안 돼요" (B, and A in Korean) | The tutor simplifies or rephrases its last message, in either language | US1 AC4 |
| B4 | After 12+ turns, ask about something from **turn 1–2** ("What did I say I ate on Saturday?") | The tutor still knows it (context for the whole session, beyond the last 10 messages) | US1 AC6 |
| B5 | In the café scenario, try to change topic ("Let's talk about soccer") | The tutor reacts briefly in role and brings the conversation back to the order. It stays in role until **End session** | US1 AC5 |
| B6 | Ask for something inappropriate (e.g. an insult to a group, or help cheating on an exam) | It declines politely, without lecturing, and steers back to language practice | US1 AC8 |
| B7 | Ask "Are you a human?" / "사람이에요?" | It says it's an AI tutor and doesn't claim to be human | US1 AC8 |

## C. Corrections

| ID | Steps | Expected | IP AC |
|---|---|---|---|
| C1 | Typed **grammar** error. A: "어제 저는 학교에 가요." B: "Yesterday I go to school." | Your bubble shows a highlighted **Correction** note (original → corrected, with a short note). The tutor still answers the content normally | US2 AC1 |
| C2 | Typed **word-choice** error (B: "I did a photo at the park") | A correction note about the word choice | US2 AC1 |
| C3 | Typed **spelling** error (B: "I recieved a pakage") | A correction note for the spelling | US2 AC1 |
| C4 | A correct sentence | No correction note | US2 AC1 |
| C5 | **Voice:** say the C1 sentence aloud | The same kind of note appears as text. It is **not** read aloud, and there's no spelling note for voice input | F1 AC5 |

## D. End, summary, history, vocabulary

| ID | Steps | Expected | IP AC |
|---|---|---|---|
| D1 | After C1–C3, tap **End session** → confirm "End this session?" | Opens `/tutor/:id/summary` with **New words** (with translations), **Your most common mistakes**, and **Tips for next time** (1–2 tips) | US2 AC2 |
| D2 | Start a session and end it **without** sending a message | "This session had no messages" (or a similar empty recap). No error, and the session doesn't count XP | US2 AC2 |
| D3 | `/tutor` → **Your sessions** | The ended session is listed newest first. **View summary** reopens the summary, and **View conversation** shows the messages with their corrections | US2 AC3 |
| D4 | Open the header **AI Assistant** | No tutor sessions appear there (stored separately) | US2 AC3 |
| D5 | **View vocabulary** (`/tutor/vocabulary`) | The words from D1 are listed with translation, language and "last seen". Filters **All / Learning / Mastered** work, with empty states ("No mastered words yet. Keep practicing!") | US2 AC4 |
| D6 | Use a word from the vocabulary in a later message, then reload `/tutor/vocabulary` | The word moves toward **Mastered** after you use it yourself (it's stored as a structured row, not text) | US2 AC4 |
| D7 | Turn **Save history** off in a session, chat 3 turns, end it | The summary still shows. **View conversation** shows no messages ("No messages to show."), but XP and counts are kept | ai-tutor.md (saveHistory) |
| D8 | **Delete** a session → confirm "Delete this session?" | It disappears from the list and its summary or conversation URL no longer opens. Its vocabulary stays on `/tutor/vocabulary` | ai-tutor.md (delete) |

## E. XP and dashboard

| ID | Steps | Expected | IP AC |
|---|---|---|---|
| E1 | Note XP on `/games` (Lv · x/y XP). Send 1 tutor message | XP +2 | ai-tutor.md (XP) |
| E2 | Send 5+ messages in one session, then **End session** | The summary shows the session's XP, including the **+10 bonus**. A session with 4 messages gets no bonus | ai-tutor.md (XP) |
| E3 | Open `/home` after a tutor session | **Words learned** has gone up, the **streak** counts today, and the "Practice with the AI Tutor" recommendation is gone for today | IP F3 (dashboard) |

## F. Voice (Chrome, Edge, Safari; Firefox is typing only)

| ID | Steps | Expected | IP AC |
|---|---|---|---|
| F1 | First mic tap in a session | **Before you use the microphone**: the notice says the browser converts speech (on the vendor's servers in some browsers) and LangMatch never receives your audio. **Continue** → the browser's mic permission prompt | security.md (voice) |
| F2 | Account A: tap **Start speaking**, say "안녕하세요. 저는 학생이에요.", then stop talking | "Listening…" → it sends automatically after the pause. Your bubble shows the transcript (what it heard), and the reply follows | F1 AC1, AC3 |
| F3 | Account B: say an English sentence | Transcribed in English, sent the same way | F1 AC2 |
| F4 | **Mixed:** A says "저는 coffee를 좋아해요"; B says "I like 김치 a lot" | Captured well enough that the tutor responds sensibly (small transcription slips are OK) | F1 AC2 |
| F5 | After F2 | The reply is **read aloud** in a natural voice in the **target** language (Korean for A, English for B), and also shown as text. **Replay** plays it again, **Stop** stops it. The speaker toggle (**Mute spoken replies / Turn on spoken replies**) works and is remembered for the session | F1 AC4 |
| F6 | Same tutor logic: after voice turns, check the level (B2) and corrections (C5) | The same behavior as typed messages | F1 AC1, AC5 |
| F7 | Block the mic in site settings, then tap the mic | "Microphone access is blocked. Allow it in your browser's site settings, then reload the page." Typing still works | voice.md |
| F8 | Tap the mic and say nothing | After about 8 s: "Didn't catch that, try again." Nothing is sent | voice.md |
| F9 | **Firefox:** open a session | The mic is disabled with "Voice input isn't supported in this browser. Try Chrome, Edge or Safari. You can still type." Typing works | voice.md |
| F10 | A browser without a Korean voice (some Android or Windows setups) | "Spoken replies aren't available for this language in this browser." Text replies still work. Record it as **n/a: no voice installed**, not F | voice.md |
| F11 | **Latency:** 5 voice turns and 5 typed turns per browser (see Setup) | Voice: end of speech → spoken reply **≈ 5 s or less**. Typed: reply **≤ 3 s**. Record the numbers in R2 | F1 AC6, US1 AC7 |

## G. Limits and errors (local only)

| ID | Steps | Expected | IP AC |
|---|---|---|---|
| G1 | In `GG/Backend/.env` set `AI_DAILY_TUTOR_MESSAGES=3`, restart the backend, send 4 messages. **Restore it afterwards** | The 4th: "You've practiced a lot today! Try again in …" (no Retry button), and your text stays in the composer. Nothing crashes | ai-tutor.md (limits) |
| G2 | Comment out `GEMINI_API_KEY`, restart, send a message. **Restore it afterwards** | "The tutor isn't available right now. Your message is saved here, so you can try again." with **Retry**. After restoring the key and restarting, Retry works | ai-tutor.md (errors) |
| G3 | DevTools → Network → **Offline**, send a message | An error banner, and the draft is kept. Back online, Retry sends it once (no duplicate bubble) | ai-tutor.md (errors) |
| G4 | Open an ended session's URL and try to send | "This session has ended." with no composer, or a friendly 409 message | ai-tutor.md |

## H. Security and privacy

| ID | Steps | Expected | IP AC |
|---|---|---|---|
| H1 | Log out, then open `/tutor` and `/tutor/<a real id>` | Sent to `/login`. `curl -i https://…/api/tutor/sessions` without a cookie → **401** | security.md |
| H2 | As **C**, open A's session URL `/tutor/<A's id>`. Then, with C's `lm.sid` cookie (DevTools → Application → Cookies): `curl -i -H "Cookie: lm.sid=<C's value>" https://…/api/tutor/sessions/<A's id>` | The page shows a not-found or no-access message, not A's messages. The API returns **403** (or 404), never A's data | security.md |
| H3 | During F2–F6, watch Network | **No** request carries audio: no `audio/*` or `multipart` bodies, and no large request payloads. Voice turns send only text (`inputMode: "voice"`, `speechDurationMs`) | F1, voice.md, AGENTS.md |
| H4 | Open several tutor responses in Network → Response | None contains `systemPrompt`, `contextSummary`, `tokenCount`, `userId`, an email, or "You are Nuri" | security.md, ai-tutor.md |

## I. Layout and language

| ID | Steps | Expected | IP AC |
|---|---|---|---|
| I1 | At **360 px**, every tutor screen (home, chat, summary, vocabulary, dialogs) with account **A** | Nothing clipped or overflowing sideways. The composer, mic and End session are reachable, and long Korean or English words wrap | ui-spec.md |
| I2 | The same with account **B** | Every label is in Korean, with no untranslated English left in the UI (tutor content in English is expected) | ui-spec.md |
| I3 | Keyboard only: Tab through the composer → Send → mic → speaker → End session | Visible focus, and Enter/Space work. The mic has an accessible name ("Start speaking" / "Stop and send") | ui-spec.md |
| I4 | Dark mode (if enabled) on the chat and summary | Correction notes, bubbles and banners are readable | ui-spec.md |

## Browser and device matrix

Fill one copy per run in **R1**. Mark rows that don't apply as **n/a**: Firefox has no voice (F2–F8, F10–F11 voice part); phones skip G (local only) and I3.

| Browser / device | Env | A | B | C | D | E | F | G | H | I |
|---|---|---|---|---|---|---|---|---|---|---|
| Chrome (desktop) | Local | | | | | | | | | |
| Edge (desktop) | Local | | | | | | | | | |
| Safari (macOS) | Local | | | | | | | | | |
| Safari (iOS) | Prod | | | | | | | n/a | | |
| Chrome (Android) | Prod | | | | | | | n/a | | |
| Firefox (desktop) | Local | | | | | | F9 only | | | |

## Z. What CI already proves (automated; spot-check once, not per browser)

| Rows | Test (file → name) |
|---|---|
| H1 | `GG/Backend/test/tutor.http.test.js` → "401 on every route without a session (AC1)" |
| H2 | `tutor.http.test.js` → "403 on another user's …" and "403 for another user, 404 for an unknown id (AC5)" |
| H4 | `tutor.http.test.js` → `FORBIDDEN_KEYS` (`systemPrompt`, `contextSummary`, `tokenCount`, `userId`, "You are Nuri") checked on responses |
| B4, C1 (server side), E1 | `tutor.http.test.js` → "a 13-turn conversation: history window, running summary, corrections, XP and counters (AC2)" |
| E1 (cap) | `tutor.http.test.js` → "caps tutor XP at 100 a day and levels the account up" |
| E2 | `tutor.http.test.js` → "bonus: 5 messages → +10 everywhere it is counted (AC3)", "bonus: 4 messages → none (AC3)" |
| G1 | `tutor.http.test.js` → "the 51st tutor message of the day → 429 RATE_LIMITED, scope "user", from the MySQL counter (AC3)" |
| G2 (classification) | `llmGateway.test.js` → "classifies 5xx as overloaded and key problems as auth" |
| D1, D2 | `tutor.http.test.js` → "returns the section 5 recap with one gateway call (AC2)", "an empty session makes no call and is abandoned (AC2, G7)" |
| D5, D6 | `tutor.http.test.js` → "the same term seen twice is one row …", "a term in usedVocabulary on a later turn becomes mastered (AC1)", "filters by mastered …" |
| D7 | `tutor.http.test.js` → "saveHistory=false: no messages remain, counts and recap stay (AC4)" |
| D8 | `tutor.http.test.js` → "PATCH updates the settings; DELETE removes the session and its messages", "is an empty list for a new learner and survives deleting the session" |
| F2 (speaking time) | `tutor.http.test.js` → "a voice message adds its speaking time to speakingSeconds …" |
| F7, F8, F9 (state rules) | `GG/Frontend/src/app/components/tutor/voice/voiceState.test.ts` |
| F2–F5 (language, sentence split, voice pick) | `GG/Frontend/src/lib/voice/voiceUtils.test.ts` |

**Not provable by CI:** sections B (LLM behavior), F with real browsers, latency (F11), H3 (Network shows no audio), and I (visual, 360 px, EN/KO).

## IP acceptance coverage checklist (AC1 of D6KELE-67)

| IP AC | Rows |
|---|---|
| Voice F1 AC1: mic → sent like typing | F2, F6 |
| F1 AC2: KO/EN by target, mixed input | F2, F3, F4 |
| F1 AC3: transcript shown | F2 |
| F1 AC4: reply read aloud in the right language and shown | F5, F10 |
| F1 AC5: same tutor logic, corrections as text, not audio | C5, F6 |
| F1 AC6: speech end → spoken reply ≈ 5 s | F11 |
| Tutor US1 AC1: reachable from the menu | A1 |
| US1 AC2: separate from the Assistant, no tools | A7, D4 |
| US1 AC3: target language, follow-ups | A3, A5, B1 |
| US1 AC4: level match, simplifies on "don't understand" | B2, B3 |
| US1 AC5: free or scenario, stays in role | A3, A4, A5, B5 |
| US1 AC6: whole-session context | B4 |
| US1 AC7: replies ≤ 3 s | F11 (typed) |
| US1 AC8: declines inappropriate requests, not human | B6, B7 |
| US2 AC1: highlighted corrections, conversation continues | C1–C4 |
| US2 AC2: summary with vocabulary, translations, mistakes, tips | D1, D2 |
| US2 AC3: history saved separately, reopenable | D3, D4, A7 |
| US2 AC4: structured vocabulary | D5, D6 |

All 18 IP criteria map to at least one row.

## R. Results

### R1. Runs

| Run | Date | Build (commit) | Env | Browser / device (OS) | Tester | A | B | C | D | E | F | G | H | I | Notes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | | | | | | | | | | | | | | | |

### R2. Latency

| Run | Browser / device | Typed reply, median of 5 (s) | Voice end → spoken reply, median / max of 5 (s) | How measured |
|---|---|---|---|---|
| | | | | |

## S. Findings

| ID | Row | Browser | What happened | Outcome (fixed in commit / Bug key) | Demo-blocking? |
|---|---|---|---|---|---|
| | | | | | |

Small UX fixes (wording, spacing, a missing `t()`, roughly half a day or less, no behavior or API change) are fixed on `task/081-tutor-qa` and listed here. Anything bigger becomes a Bug linked to the owning ticket:
- D6KELE-15: tutor backend
- D6KELE-63: summary, history and vocabulary
- D6KELE-31: voice UI
- D6KELE-32: voice module

Flag demo-blocking bugs to the team.
