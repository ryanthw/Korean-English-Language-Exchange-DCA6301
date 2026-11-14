# Task 031 plan — Tutor session summary, history reopen and vocabulary pages (frontend)

Status: **implemented with the recommended options** (owner said "implement with your recommendations"). Deviations: D1 — D6KELE-15 still unmerged, so `src/api/tutor.ts` is a temporary minimum (3 calls + types) to be replaced by D6KELE-15's file; helper file is `summaryDisplay.ts` (a `tutorSummary.ts` clashes with `TutorSummary.tsx` on case-insensitive filesystems); no fixture/mock wiring was added; `SummaryStates.tsx` was folded into the pages. Level-up is read from router state `{ levelUp: { from, to } }` and the XP split from optional `stats.bonusXp` — both need D6KELE-32/15 to supply them.

Jira **D6KELE-63** (Epic D6KELE-3). Branch `task/031-tutor-summary-vocabulary`. Specs: ui-spec.md (`/tutor/:sessionId/summary`, `/tutor/vocabulary`), user-flows.md section 2 step 5, research/tutor-scenarios.md section 5 (5.2 JSON, 5.4 mock), api.md → "New endpoints — AI Tutor" including the **Objects** block added on `task/026-tutor-backend`.

> Task number: 031 is the next free number on origin today (branches go up to 030). Re-check before pushing (see the task-number memory); rename if someone claimed it.

## What the code does today (findings)

1. `GG/Frontend/src/api/tutor.ts` does **not exist** on `main` or on any origin branch (D6KELE-15 isn't merged). The ticket says to use its client and not add a second one.
2. No `components/tutor/` folder, no `/tutor*` routes, no "AI Tutor" sidebar item yet.
3. **No celebration pattern exists** in the frontend (searched for confetti / level-up). Games has none to reuse.
4. The frontend has **no test runner** (`package.json`: only `lint`, `typecheck`, `build`). The dashboard keeps logic in pure `.ts` helpers next to the components (`learningStats.ts`, `streak.ts`, …) and verifies by lint + typecheck + manual check. I'll follow that.
5. `dashboard/profileSummary.ts` already exports `languageLabel(value, t)` and `proficiencyLabel(value, t)` (EN/KO), which tutor-scenarios.md 5.4 says to reuse.
6. Response shapes (from `task/026-tutor-backend`, api.md **Objects**): `session = { id, scenario: {id, slug, titleEn, titleKo} | null, targetLanguage, proficiencyLevel, status, messageCount, xpEarned, saveHistory, voiceEnabled, summary | null, startedAt, endedAt }`; message = `{ id, role, inputMode, content, correctedText, feedback[], createdAt }`. `summary` is the 5.2 JSON.
7. Date formatting elsewhere is hand-rolled `toLocaleDateString('ko-KR' | 'en-US', …)` (e.g. `Schedule.tsx`). I'll do the same from `language`.

## Gaps the specs leave open (need a decision)

| # | Question | Options | Recommendation |
|---|---|---|---|
| D1 | `src/api/tutor.ts` isn't merged. How do I build against it? | (a) **Wait** for D6KELE-15's small PR, then branch from `main`. (b) Branch from D6KELE-15's branch and rebase later. (c) Add my own `tutor.ts` stub. | **(a)**, or (b) if it is up soon. **Not (c)**: the ticket forbids a second client and it would conflict on merge. Until then I can build the pure helpers and components. Only the page wiring and routes need the client. |
| D2 | **Level-up.** `POST /end` returns `{ session }`, which has no level before/after. The ticket wants a celebration "if the level changed". | (a) Ask D6KELE-32 to add `levelBefore` / `levelAfter` (or `leveledUp`) to the `/end` response. This is an API-contract change. (b) Frontend compares `GET /api/dashboard/summary` `learning.level` before and after End. That is fragile, belongs to the chat page, and isn't possible when reopening from history. (c) No celebration until the API supports it. | **(a)**, shown only right after End (passed through router `state`), never on reopen from history. Until D6KELE-32 lands I build the banner and test it with the mock. |
| D3 | **XP breakdown** ("per-message XP + the session bonus"). Summary has only the total `stats.xpEarned`. The bonus (+10 at ≥ 5 messages) is capped by the 100 XP/day limit, so I can't derive it reliably. | (a) Server adds `stats.bonusXp` (and per-message XP = total − bonus). (b) Frontend infers `+10` when `learnerMessages ≥ 5`. Wrong on capped days. (c) Show the total only. | **(a)**. Fallback **(c)** (total only, plus "includes the session bonus" is *not* shown). Not (b), since it can show a wrong number. |
| D4 | **View conversation**: where do read-only messages show? `/tutor/:sessionId` is the chat page (D6KELE-15), which redirects completed sessions here per the ticket. | (a) Expandable "Conversation" section on the summary page, loaded from `GET /sessions/:id`. (b) Make the chat page render read-only when `status !== 'active'`. | **(a)**. Keeps all work inside my files, and the chat page stays D6KELE-15's. |
| D5 | **Practice again** needs the scenario id. | `session.scenario.id` (the 5.2 `summary.scenario` has only slug and titles). For free conversation (`scenario = null`) → `POST /sessions { scenarioId: null }`. Carry over the session's `voiceEnabled` and `saveHistory`. | As stated. No decision needed unless the team wants the defaults reset. |

I'll proceed with the recommendations once approved. D2 and D3 need a note to whoever owns D6KELE-32.

## Files

New (all under `GG/Frontend/src/app/components/tutor/`):

| File | Purpose |
|---|---|
| `TutorSummary.tsx` | Page for `/tutor/:sessionId/summary`. Loads `getTutorSession(id)` (or uses `location.state.session` from End, then still refetches only for messages when "View conversation" is opened). |
| `TutorVocabulary.tsx` | Page for `/tutor/vocabulary`. Calls `listTutorVocabulary({ mastered? })`. |
| `tutorSummary.ts` | Pure helpers: `summaryViewState(session)` → `'redirectActive' \| 'abandoned' \| 'ready'`; `feedbackTypeLabel(type, t)` (Grammar/문법, Word choice/어휘, Spelling/철자); `correctionsLine(stats.corrections, t)`; `safeSummary(raw)` (tolerates the `summary` arriving as a JSON string or with missing arrays, so nothing renders `undefined`); `formatSeenCount(n, t)`; `formatLastSeen(iso, language)`. |
| `SummaryStates.tsx` (small) | Loading skeleton, error card with Retry, abandoned empty state, "not saved" note. Shared by both pages if the shapes line up; otherwise folded into the pages. |

Edited:

- `GG/Frontend/src/app/routes.tsx`: add `tutor/vocabulary` and `tutor/:sessionId/summary` inside the authenticated `Layout`, next to `home`. React Router ranks `vocabulary` above `:sessionId`, so order doesn't matter, but I'll put the static one first.
- Nothing else. `src/api/tutor.ts`, `/tutor`, the chat page, End button, history list and sidebar item are D6KELE-15's.

No backend, no migration, no new dependency, no new UI library.

## Behaviour

**Summary page**
- Loading: `Skeleton` cards. Error (network / 403 / 404): card with message and Retry / Back to AI Tutor. 401 is handled globally by `http`.
- `status === 'active'` → `navigate('/tutor/:id', { replace: true })`.
- `status === 'abandoned'` or `summary === null` → friendly empty state ("This session had no messages") with Back to AI Tutor and Start a session. No recap, no XP block.
- Ready: header (scenario title in the UI language, or "Free conversation", target language and level via `languageLabel` / `proficiencyLabel`), then `N messages · M min · +XP`, **New words** table, **Your most common mistakes** (type label **and** colour, struck-through original → bold suggestion, note), corrections line, **Tips**. Empty `commonMistakes` → a short "No mistakes to review" line, tips still shown.
- `saveHistory === false` → note "This conversation wasn't saved. Only the recap is kept." The View conversation button is hidden.
- Level-up banner (per D2) built from `Card` + `Badge`, a CSS-only entrance animation that respects `prefers-reduced-motion`. No confetti library.
- Buttons: **Practice again** (calls `createTutorSession` → `/tutor/:newId`; disabled + spinner while pending; on 429/503 shows the same friendly banner text as the chat page), **View vocabulary** (→ `/tutor/vocabulary`), **Back to AI Tutor** (→ `/tutor`), **View conversation** (D4).
- Summary text from the AI (`pattern`, `note`, `tips`) is already in the learner's native language; the UI chrome goes through `t()`.

**Vocabulary page**
- `ToggleGroup` (All / Learning / Mastered) → `mastered` param omitted / `false` / `true`. Refetch on change, with a skeleton and an error state.
- Each row: term, translation, language label, "seen N×" / "N회 확인", last seen (localized date), and a Mastered badge (text, not colour only).
- A term seen in two sessions arrives as one row with `timesSeen: 2` (server upsert), so the page shows it once.
- Empty state links to `/tutor` (different copy for All vs a filtered-empty result).
- Layout: card list on narrow screens, table from `sm` up. 360 px: no horizontal scroll. Filter is keyboard reachable (ToggleGroup is a roving-tabindex group).

All new strings use `t('English', '한국어')`. Korean strings come from tutor-scenarios.md 5.4 where they exist; others are marked `[KO draft]` in my report for Dr. Kim.

## Mock data until D6KELE-32 lands

A `tutorSummaryFixture.ts` (like `dashboardFixture.ts`) with: full recap (the 5.2 example), 2-message session (no bonus), abandoned, `saveHistory = false`, level-up, and vocabulary rows including a `timesSeen: 2` term. Pages read it only when the API call fails **and** a dev flag is set (`import.meta.env.DEV` and `?mock=…` query), so production never shows fixture data. If the team prefers, the fixture is used for manual checks only and not wired in. **Tell me which.**

## Test plan

No frontend test runner exists, so (matching the dashboard tickets):

1. `cd GG/Frontend && npm run lint` — must pass, no new warnings.
2. `npm run verify` (build + typecheck) — no new type errors. I'll record the baseline first so I can say whether any pre-existing errors are mine.
3. Pure helpers in `tutorSummary.ts` kept free of React so they can be unit-tested if the team adds a runner. I will **not** add one here (out of scope, new dependency).
4. Manual with both servers (`docs/development.md`) in EN and KO at 360 px, once D6KELE-15/32 exist, otherwise against the fixture: 6-message session (bonus), 2-message session (no bonus), 0-message abandoned, history off, level-up, still-active redirect, API error, 403 on someone else's session, vocabulary All/Learning/Mastered/empty, keyboard-only pass.
5. I'll report exactly what I could and couldn't run. In particular, the live `/end` and `/vocabulary` can't be run before D6KELE-32.

## Risks

- D1/D2/D3 can change what the page shows; the helpers are written so these are small edits.
- `summary` is stored as TEXT (JSON). If the server returns a string rather than an object, `safeSummary` parses it. Any parse failure → treated as "recap unavailable" with a friendly message, not a crash.
- The route `tutor/:sessionId/summary` with a non-numeric id → 404 card, not a crash.

## Not doing (out of scope per ticket)

`src/api/tutor.ts`, `/tutor`, the chat page, End button, history list, sidebar entry, voice, backend for `/end` and `/vocabulary`.
