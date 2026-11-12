# Task 041 plan — AI Tutor frontend

Status: **approved (Brock, 2026-11-10): all recommendations D1–D12 as written.** Implemented on `task/041-tutor-frontend`; the API client is its own commit on `task/041a-tutor-api-client`.

Task: [041-tutor-frontend.md](041-tutor-frontend.md) · Jira D6KELE-15

## What the code does today (findings)

1. **No tutor UI exists on `main`.** The backend (task 026) is merged: `/api/tutor/scenarios`, `/sessions` (POST, GET, GET `:id`, PATCH, DELETE) and `/sessions/:id/messages`. `/end` and `/vocabulary` are in PR #38 (open).
2. **`api/tutor.ts` already exists on PR #37** (D6KELE-63) as a "temporary minimum" with `getTutorSession`, `createTutorSession` and `listTutorVocabulary`, and it says to keep this ticket's version on conflict. Its `createTutorSession` returns `{ session }` only; api.md says `{ session, openingMessage }`. I'll keep those three names and signatures (widening the return type) so #37 merges without edits.
3. **The "sidebar" is a bottom tab bar** (`AppShell.tsx`, `navItems`, 5 items; `Layout.tsx` only re-exports the shell). A sixth item fits at 360 px (labels already truncate at `max-w-[4.5rem]`).
4. **Quick links** are a typed list (`dashboard/quickLinkItems.ts`, 6 entries, each `to` must be a route).
5. **`dashboard.tutorEnabled`** is read by the backend (`gameConfig.js`, `recommendationService.js`) and defaults to `false`. Only `config/game-runtime.json` changes; existing tests pass the flag explicitly, so none depend on the file's value (to confirm when I run `npm run verify`).
6. **PR #46 (voice UI, draft)** expects: `TutorComposer` `onSend` + `leadingControls`; `TutorMessageBubble` `actions`; the chat exposing `session.targetLanguage`, `session.voiceEnabled`, a `replyPending` flag and an `onReply(reply)` callback; `updateSession(id, { voiceEnabled })` in `tutor.ts`. It also adds a dev-only route `/tutor/voice-sandbox`, which React Router ranks above `/tutor/:sessionId`, and it hits a React `forwardRef` warning in `components/ui/alert-dialog.tsx` that my delete dialog will hit too.
7. **Frontend has no test runner** (`package.json`: lint, typecheck, build only). AGENTS.md's "add tests" can't be met with `node:test` for TSX. See D8.
8. **Toasts:** `sonner` is already used across the app (`App.tsx` mounts the Toaster).
9. **Errors:** the shared `http` client rejects with an axios error; the body is at `error.response.data` (`{ code, message, retryAfterSeconds?, scope? }`). 401 is already handled globally.

## Decisions

| # | Question | Options | Recommendation |
|---|---|---|---|
| D1 | How to land `tutor.ts` "first" | (a) Separate PR from branch `task/041a-tutor-api-client` (precedent: `001a-sessions`), then the UI branch stacks on it. (b) One PR | **(a).** The ticket asks for it so #37 and #46 can build on it. Needs Brock's go-ahead on the `041a` name |
| D2 | Voice seam so D6KELE-31 never edits `TutorChat.tsx` logic | (a) `TutorChat` calls one hook, `useTutorVoiceSlots({ session, replyPending, send })`, from `tutor/voiceSlots.tsx`. Today it returns empty slots `{ leadingControls, bubbleActions(message), headerControls, onReply }`. D6KELE-31 part 2 replaces only that file's body. (b) Only the component slots; D6KELE-31 edits `TutorChat` to add the hook | **(a).** Gives #46 one file to change and `TutorChat` no voice code. The hook contract matches #46's PR text |
| D3 | Where the speaker toggle goes (Daniel's open question) | (a) In the chat header, between the Save history switch and End session. (b) Inside the composer | **(a).** It's a session setting like Save history. `headerControls` renders there |
| D4 | Privacy notice (security.md copy) | (a) A dialog on the first "start" click (scenario or Free) with "I understand", as in user-flows 2.2, remembered in `localStorage` per user (`lm_tutor_notice_ack_v1:<userId>`). Also a one-line reminder under the composer. (b) A banner on `/tutor/:id` (ui-spec) | **(a)** because it comes before the first message is sent, which is what the notice is for. Direct visits to `/tutor/:id` with no acknowledgement show a dismissible banner. If localStorage is blocked, the dialog shows every time |
| D5 | Persona avatar (no asset exists) | (a) A small inline SVG component built from the avatar brief (speech bubble, two dot eyes, smile, ㄴ stroke, theme tokens, decorative `alt=""`), idle state only. (b) Emoji | **(a).** Name `Nuri / 누리`, greeting and personality text from tutor-scenarios.md section 1, all in `tutor/persona.ts` (one constant, as asked). Listening/speaking states are left to D6KELE-31 |
| D6 | What the 429 and 503 UI does | `user` scope: banner "You've practiced a lot today! Try again in {time}", composer disabled, text kept. `service` scope: "The tutor is busy right now, try again in {time}", Retry enabled. 503: "The tutor is unavailable right now" + Retry. All three keep the draft. `{time}` = `retryAfterSeconds` formatted ("2 h 10 min", "45 min", "30 s"; Korean "2시간 10분") | **As listed.** The ticket gives the copy; the formatter is a pure function. The user-flows line "try again tomorrow" is superseded by the ticket |
| D7 | Retry and double-send rules | A `pendingRef` guard plus state, so Enter-mashing or voice+typing can't fire two requests. The learner's text appears as a "sending" bubble. On failure the bubble is removed, the draft stays in the composer (typed) or in a `failedPayload` (voice, which has no draft), and the banner's Retry resends exactly that payload | **As listed** (PR #31's risk note: two in-flight messages read the same history) |
| D8 | Tests with no frontend runner | (a) Put the logic in pure `.ts` files (error mapping, time formatting, history paging, notice ack, bubble state) and test them with `node:test` run through `npx tsx`, **without** adding a dependency, via a throwaway check as PR #37/#46 did, and say so in the report. (b) Add Vitest | **(a)** for now. Adding a test framework is a team decision (new dependency, CI). I'll offer (b) as a follow-up ticket. Real verification is the manual EN/KO 360 px run |
| D9 | `alert-dialog.tsx` ref warning (#46) | (a) Fix in this PR (wrap the overlay in `forwardRef`, a few lines in a shared `ui` file). (b) Leave it and report | **(a)**, listed in the PR as a separate commit, because this ticket is the first real user of the dialog. Say no if you want zero changes to `ui/*` |
| D10 | `/end` response and level-up | The contract returns `{ session }` only. PR #37 reads `{ levelUp: { from, to } }` from router state if present. I'll navigate to `/tutor/:id/summary` and pass `levelUp` **only if the response carries it** (it doesn't today), and note the gap | **As listed.** I won't invent a field |
| D11 | How "no target language" is detected | `GET /scenarios` returns `[]` for a profile with no target language, and `POST /sessions` returns 400 `VALIDATION_ERROR`. Show the prompt on either | **As listed.** Needs no new profile call |
| D12 | Header "Save history" off | The switch sends `PATCH { saveHistory }` and reverts with a toast if the save fails. I won't hide the session from the history list; whatever `GET /sessions` returns is shown | **As listed.** What the server does with unsaved sessions is backend scope |

## Files

**New (all under `GG/Frontend/src/`)**

| File | Purpose |
|---|---|
| `api/tutor.ts` | Types (`TutorSession`, `TutorMessage`, `TutorScenario`, `TutorFeedbackItem`, `TutorSummary`, `TutorVocabularyItem`, `TutorApiError`) and calls: `listScenarios`, `createTutorSession`, `listTutorSessions({ limit, before })`, `getTutorSession`, `sendTutorMessage`, `updateSession`, `endSession`, `deleteSession`, `listTutorVocabulary`. Keeps #37's exported names |
| `app/components/tutor/persona.ts` | The persona constant (name EN/KO, personality, greeting) |
| `app/components/tutor/TutorAvatar.tsx` | Inline SVG avatar |
| `app/components/tutor/tutorErrors.ts` | Pure: axios error → `{ kind: 'rate-user' \| 'rate-service' \| 'unavailable' \| 'not-active' \| 'profile' \| 'other', retryAfterSeconds? }`; `formatRetryTime(seconds, lang)` |
| `app/components/tutor/tutorHistory.ts` | Pure: paging (`before` = last id, "has more" = page was full), status/date labels, link target (active → `/tutor/:id`, else `/summary`) |
| `app/components/tutor/privacyNotice.ts`, `PrivacyNoticeDialog.tsx` | Notice copy (security.md, EN/KO) and acknowledgement in `localStorage` (try/catch) |
| `app/components/tutor/TutorHome.tsx` | `/tutor`: persona + greeting, scenario cards grouped Beginner→Advanced with difficulty badge, Free conversation, history list, profile prompt, error banners |
| `app/components/tutor/TutorChat.tsx` | `/tutor/:sessionId` page logic |
| `app/components/tutor/TutorMessageBubble.tsx` | Bubble; `actions?: ReactNode` on assistant messages; learner bubble shows `correctedText` with a "Correction" label + icon, expandable `feedback[]` (type label, original → suggestion, note) |
| `app/components/tutor/TutorComposer.tsx` | Textarea/input, 1000-char counter, Send; props `onSend({ content, inputMode, speechDurationMs? })`, `leadingControls?`, `disabled`, `draft` kept on failure |
| `app/components/tutor/voiceSlots.tsx` | D2 seam, empty today |
| `app/components/tutor/TutorErrorBanner.tsx`, `TypingIndicator.tsx` | Error banner with Retry; "tutor is typing" |

**Edited**

| File | Change |
|---|---|
| `app/routes.tsx` | Add `tutor` (TutorHome) and `tutor/:sessionId` (TutorChat) inside the authenticated layout. (`tutor/vocabulary` and `/summary` come from #37; the first one to merge adds its lines, I'll rebase) |
| `app/components/AppShell.tsx` | Add `{ path: '/tutor', icon: Bot, label: t('AI Tutor', 'AI 튜터') }`, active for `/tutor*` |
| `app/components/dashboard/quickLinkItems.ts` | Add `{ to: '/tutor', icon: Bot, label: ['AI Tutor', 'AI 튜터'] }` |
| `GG/Backend/config/game-runtime.json` | `dashboard.tutorEnabled: true` |
| `app/components/ui/alert-dialog.tsx` | D9, if approved |
| `docs/design/ui-spec.md` / `user-flows.md` | Only if the team picks a different answer to D4 or D6 than the current text |

No migrations, no backend code, no new dependencies. Everything uses `components/ui/*`, `lucide-react`, `motion` and `sonner` as `Chat.tsx` does.

## Behaviour details

- **Chat load:** `GET /sessions/:id`. 403/404 → friendly "not found" state. Non-numeric `:sessionId` → not found without a request. `status !== 'active'` → read-only: composer hidden, banner with a link to `/tutor/:id/summary`.
- **Send:** guard (D7) → `POST …/messages` → append `userMessage` (replacing the sending bubble, so it gains `correctedText`/`feedback`) and `reply`; vocabulary chips under the reply from `newVocabulary`; `toast("+{xpEarned} XP")` when `xpEarned > 0`; call `onReply(reply)`. `409 SESSION_NOT_ACTIVE` → switch to read-only.
- **End session:** confirm via alert-dialog, `POST …/end`, navigate to `/tutor/:id/summary`. 429/503 from `/end` (it can make an AI call) use the same banner; the session stays active.
- **Accessibility:** corrections use an icon and the word "Correction" (not colour alone); feedback expander is a real `<button aria-expanded>`; typing indicator has `role="status"`; focus returns to the composer after a reply; the message list is `aria-live="polite"`; visible focus rings from existing tokens.
- **Language:** every string `t('…', '…')`; scenario text from `titleEn/Ko`, `descriptionEn/Ko`; target language label comes from `session.targetLanguage`; nothing hard-codes Korean. Korean copy beyond tutor-scenarios.md and security.md is a draft for Dr. Kim (D6KELE-64).

## Steps (each leaves the app runnable)

1. **PR A** (`task/041a-tutor-api-client`): `api/tutor.ts` only. Checks: lint, typecheck.
2. Entry points: nav item, quick link, `tutorEnabled`, routes pointing at a minimal `TutorHome` stub.
3. `TutorHome` with scenarios, Free conversation, notice dialog, profile prompt, start errors.
4. History list: paging, delete dialog, links.
5. `TutorChat` + bubble + composer + typing + counter + XP toast + Save history + End + read-only.
6. Error states (429 both scopes, 503, Retry), voice seam.
7. Manual EN/KO 360 px pass and the report.

## Test plan

- `npm run lint` and `npm run verify` in `GG/Frontend`; compare the type-error count with `main` (63 on the other open PRs) and confirm none are in new files.
- `cd GG/Backend && npm run verify` after the `game-runtime.json` change.
- Throwaway `tsx` checks of the pure modules (D8): error mapping for each code/scope, time formatting EN/KO, paging, link targets, notice ack with storage throwing.
- Manual, both servers, own Gemini key: one Korean-target and one English-target account; 10+ turns with a correction; History → reopen active; End → summary route (404 page until #37 merges: noted); `AI_DAILY_TUTOR_MESSAGES=2` for `user` 429; invalid key for 503 and Retry; Save history toggle; delete; keyboard-only run; EN and KO at 360 px (no horizontal scroll).
- What can't be run will be listed explicitly (e.g. `service`-scope 429 needs a real or stubbed Gemini quota error; `/end` needs #38).

## Risks

- **Merge order with #37, #38, #46** (`routes.tsx`, `tutor.ts`). Mitigated by D1 and keeping #37's names.
- **Bottom nav crowding** at 360 px with a sixth item; checked in the manual pass.
- **Cross-ticket copy:** the privacy notice and Korean strings are drafts until D6KELE-64.
- **`/end` can fail with 429/503** and the session stays active; handled, but needs #38 to test.

## Questions for the team

1. D1: OK to use `task/041a-tutor-api-client` for the first PR?
2. D4: the notice dialog on the first start click (my pick), or the banner from ui-spec?
3. D9: OK to touch `ui/alert-dialog.tsx`?
4. D8: OK to ship without an automated frontend runner, and open a follow-up for Vitest?
5. Daniel (#46): is the speaker toggle in the header (D3) fine, and does the `useTutorVoiceSlots` seam (D2) work for you?

## Implementation notes (deviations from the plan)

- **Finding 5 was wrong:** `GG/Backend/test/gameConfig.test.js` asserts the shipped `game-runtime.json` equals the defaults. Turning `tutorEnabled` on needed a one-line change to that assertion (only `tutorEnabled` differs now).
- **Quick links grid:** 7 links no longer fill the 6-column desktop grid, so `QuickLinks.tsx` uses `lg:grid-cols-7`.
- **Nav icon:** `GraduationCap` (the header already uses `Bot` for the AI Assistant).
- **Composer draft** is owned by `TutorChat` (controlled input) so a failed send keeps typed text and a retry that succeeds clears it.
- **Privacy reminder:** a short "Don't share personal information." line under the composer, plus the dismissible banner on the chat page when the notice was never acknowledged.
- **D8 checks:** the pure modules (`tutorErrors.ts`, `tutorHistory.ts`, `privacyNotice.ts`) were checked with a throwaway script bundled by esbuild (not committed).
