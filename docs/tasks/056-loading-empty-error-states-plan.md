# Plan: Task 056, consistent loading, empty and error states (D6KELE-92)

**Status:** proposed, waiting for team review. Task file: [`056-loading-empty-error-states.md`](056-loading-empty-error-states.md). Branch: `task/056-loading-empty-error-states` (from `main` after PR #76 merged). Frontend only: no migration, endpoint or backend change.

## Findings: current behavior per page

"Spinner" = a centered `Loader2`. "Raw" = shows `err.message` or a server `error` string to the user.

| Page | Loading now | Empty now | Error now |
|---|---|---|---|
| **Discover** | Spinner + "Loading partners…" | Has an empty state (out of cards) | `loadError` is `err.message`, **raw**, shown as plain text. Has a retry button already (check on implementation) |
| **MyPartners** | Spinner | Good: "No partners yet" + "Find Partners" link (emoji icon, hand-rolled) | Toast only; the page then falls through to the **empty state**, which is wrong (a failed load looks like "no partners") |
| **Chat** | Spinner for partner; spinner for messages | Has `ConversationPrompts` for an empty chat | Both loads `catch {}` silently: a failed load shows an **empty chat**, indistinguishable from a new one. No retry |
| **Schedule** | Spinner (**blue**, `accent-blue`) in 2 places (my grid, partner modal) | "No scheduled meetings yet" | My availability: friendly message + Retry (done in task 038). Meetings list, friends list and the partner modal load: silent or toast, no Retry |
| **PostcardHub** | Spinner (inbox); inline "Loading partners…" (English-only, hard-coded) | "No partners yet", "No postcards yet" (inbox) | Toast only. A failed inbox load falls through to "No postcards yet". `toast.error('Could not upload image')` and `` `Max ${MAX_STICKERS} stickers` `` are English-only |
| **Games** | Spinners per section (partners, challenges, teams, team board, friend pool) | Several: "No accepted partners yet.", "No active quests yet.", "No invite-ready friends…" | Mostly toast. Some surface `ax.response?.data?.error` (**raw**) in a toast (invite error) |
| **GamesProfile** | Spinner | Per-card ("No badges yet.", "No active team yet.") | `try/finally` with **no catch**: a failed load leaves an unhandled rejection and a blank-looking page of zeros |
| **Profile** | Spinner | n/a (form) | `console.error` + toast "Could not load profile", then shows an empty form that could be saved over real data |
| **ViewProfile** | Spinner | "No game stats yet." | `catch` only logs to the console, then renders an empty profile. No message, no Retry |
| **AIAssistant** | In-chat spinner while sending | Welcome + quick prompts | Error becomes an assistant bubble via `errorToAssistantText` (`AIAssistantContext.tsx:42`): daily 429 is friendly, but everything else shows **raw** `response.data.error` / `err.message`, and the 503 text is English-only (`Sorry! …`). `syncFromServer` failure is swallowed |
| **Translator** | Spinner while translating (an action, so fine) | n/a | Daily-limit 429 is friendly (`aiLimit.ts`). Everything else shows `err.response?.data?.error \|\| err.message`, **raw** |

**Existing building blocks:** `ui/skeleton.tsx`, `ui/alert.tsx`, `ui/sonner.tsx`, `dashboard/DashboardErrorBanner.tsx` (message hard-coded to "dashboard"), `tutor/TutorErrorBanner.tsx` + `tutor/tutorErrors.ts` (429/503 mapping, friendly copy), `utils/aiLimit.ts` (daily-limit copy). Dashboard cards use `Skeleton` shaped like their rows (`ActivityFeed.tsx`).

**Not in `ui/` yet:** `empty-state.tsx`, `error-banner.tsx`.

**Out of the ticket's list but touched by the same bugs:** none added. Games has several sub-sections; this plan covers only its page-level loads (see Q1).

## Plan

### 1. Shared components (new, small)
- `components/ui/empty-state.tsx`: `EmptyState({ icon: LucideIcon, title, body?, action? })`. Centered, `text-muted-foreground` body, icon in a soft accent circle (same as Discover's profile gate). `action` is a `ReactNode` so callers pass a `Button asChild` + `Link` or an `onClick` button. Icons only, no illustrations.
- `components/ui/error-banner.tsx`: `ErrorBanner({ message?, onRetry, retrying?, className })`. Built on `Alert variant="destructive"`, like `DashboardErrorBanner`. Default message: "Something went wrong. Please try again." / "문제가 생겼어요. 다시 시도해 주세요." Callers pass a page-specific friendly message. It never receives or renders an `Error` object, only a string chosen by the caller.
- `lib/loadError.ts` (+ test): `friendlyLoadError(err, t, fallback)`. Returns the AI limit copy (via `dailyLimitRetrySeconds` / `dailyLimitMessage`) for the daily 429, the tutor-style busy/unavailable copy for 429 service / 503, and otherwise the caller's fallback string. It **never** returns `err.message` or `response.data.error`. This is the single place that keeps raw text out of the UI.
- `DashboardErrorBanner` stays as is (out of scope; it works). Optional follow-up: have it wrap `ErrorBanner`. Not in this PR.

### 2. Per-page changes
Skeletons are shaped like the content they replace; `Loader2` stays only on buttons for short actions. Every initial load that can fail gets an `error` state; the failed state **replaces** the empty state (fixes the MyPartners / PostcardHub / Chat / ViewProfile "failed looks empty" bug).

| Page | Loading | Empty | Error + Retry |
|---|---|---|---|
| Discover | Card-shaped skeleton (photo block, name line, 3 chips) | Keep; switch to `EmptyState` | `ErrorBanner` with `friendlyLoadError`, Retry = `load()`. Keep the profile-incomplete gate as is |
| MyPartners | Skeleton rows (avatar + 2 lines + button) | `EmptyState` (Users icon) + "Find Partners" → `/discover` | `ErrorBanner` + Retry = `load()`; no empty state on error |
| Chat | Partner: header + bubble skeletons; messages: 3 alternating bubble skeletons | Keep `ConversationPrompts` | Partner load failure and message load failure each get `ErrorBanner` + Retry (replaces the silent `catch`) |
| Schedule | Grid-shaped skeleton (replaces blue spinner) for my grid and the partner modal; skeleton rows for meetings | `EmptyState` for "No scheduled meetings yet" | Keep availability error; use `ErrorBanner` there; add the same for meetings list, friends list and partner-modal availability |
| PostcardHub | Skeleton postcard tiles for inbox; skeleton chips for partners | `EmptyState` for inbox and partners (bilingual; fixes English-only text) | `ErrorBanner` + Retry for inbox and partners (replaces toast-then-empty). Translate the two English-only toasts |
| Games | Skeleton rows for each section that has a `Loader2` today | Keep copy; use `EmptyState` where the section is a full block | `ErrorBanner` + Retry for the partner, challenge, team and quest loads; replace `ax.response?.data?.error` in the invite toast with `friendlyLoadError` |
| GamesProfile | Skeleton cards | Keep per-card empties | Add `catch`; `ErrorBanner` + Retry; no zeros on failure |
| Profile | Skeleton form | n/a | `ErrorBanner` + Retry and **no form** on failed load (so a blank form can't be saved over real data) |
| ViewProfile | Skeleton header + stat cards | Keep | `ErrorBanner` + Retry instead of a silent empty profile |
| AIAssistant | Keep in-chat typing indicator (it is a short action) | Keep welcome/prompts | Make `errorToAssistantText` use `friendlyLoadError` so 429/503/other are friendly and bilingual (no raw text). Retry: re-send the last message from the error bubble. `syncFromServer` failure: leave as is (non-blocking), noted in report |
| Translator | Keep button spinner (action, ~1 s) | n/a | Replace raw `err.response.data.error \|\| err.message` with `friendlyLoadError`; keep the daily-limit message |

### 3. Toasts
Convention for action results (not page loads): `toast.success(...)` for done, `toast.error(...)` for failed, always `t()`, fixed `id` for ones that can repeat. No `err.message` in toasts. This PR only fixes the places the audit found (PostcardHub English-only toasts, Games invite toast); it does not rewrite every toast.

### 4. Korean copy for Dr. Kim
The PR description will list every new `t('English', '한국어')` pair in a table. Draft pairs so far: "Try again / 다시 시도", "Something went wrong. Please try again. / 문제가 생겼어요. 다시 시도해 주세요.", "We couldn't load X. / X을(를) 불러오지 못했어요." per page (final wording in the PR).

## Tests (same commit as the code)
Vitest is on `origin/task/075-frontend-vitest` (PR #70, open), not on `main`. See Q2.
- `lib/loadError` unit tests: daily 429 → limit copy; 429 service / 503 → busy / unavailable; network error, 500, plain `Error('SQL ...')`, and an Axios error with `data.error: 'stack trace…'` → the fallback and **never** the raw text, in both languages.
- If Vitest is not available: the same pure function is written so it can be checked with `node:test` or added to Vitest later; component behavior is covered by the manual matrix below.
- **Manual (acceptance criterion 3):** for each page, DevTools → Network → "Offline" (error), "Slow 3G" (skeleton), and an account with no data (empty). Checked in English and Korean at 360 px, no horizontal scroll, light and dark.

## Verification
`cd GG/Frontend && npm run lint && npm run verify`, plus the manual matrix. Results go in a Results section here, including anything not run.

## Risks
- **Games.tsx is 2,100 lines with many sections.** Mitigation: page-level loads only (Q1); one commit per page.
- **Open PRs touching the same files:** #76 is merged. #71 (task 076) edits `Games.tsx`; #68 (073) touches many files. Rebase on conflict.
- **Retry re-fires `load()`.** Pages must guard against double-submit while retrying (`retrying` prop disables the button).
- **Error state replacing the empty state changes behavior** where pages today fall through to "empty" on failure. This is intended, but it is visible.

## Open questions for the team
- **Q1: Games depth.** Games has about 8 independently loading sections. Options: (a) page-level loads only, leave section spinners/toasts (recommended, keeps this at 2 points); (b) every section gets skeleton + error + Retry. Needs your pick; (b) is probably 2–3× the work.
- **Q2: Tests.** PR #70 (Vitest) is open. Options: (a) merge #70 first and use Vitest for `loadError` (recommended); (b) write the tests with `node:test` against a plain `.mjs`/TS-stripped copy; (c) ship without unit tests and rely on the manual matrix. `AGENTS.md` requires tests with the code, so (c) needs your explicit OK.
- **Q3: AIAssistant error bubble.** Today's bubble shows raw server text. Proposal: friendly bilingual bubble via `friendlyLoadError` plus a Retry button that re-sends the last message. Alternative: friendly text only, no Retry. Recommended: with Retry (ticket says AI errors get Retry).
- **Q4: Page-level error placement.** Inline `ErrorBanner` at the top of the content area (like the dashboard) versus replacing the content. This plan uses replace-content for Profile/GamesProfile/ViewProfile/Chat (a partial or empty form is unsafe) and banner-above for list pages that may have stale data. Say if you'd rather have one rule.
