| Empty state: 10 topic tabs (scroll sideways) × 9 cards each, English + Korean lines; Edit puts the English text in the input; EN and KO | P |  || Send posts the English text; the panel opens with 10 topic tabs × 9 cards; X closes it; no horizontal scroll at 360 px; EN and KO | P |  || 1536×730 (laptop): flips upward over **both** videos, and its top edge is at −2 px (slightly off-screen) | F | [D6KELE-119](https://dca-6301.atlassian.net/browse/D6KELE-119) || **Covers the remote video.** The pop-up is 466 px tall (EN) / 390 px (KO) because the 11 chips wrap, so there's never room below the controls and Radix flips it upward (`data-side=top`) over the remote video, and over the local one too in EN. Same at 360×900 | F | [D6KELE-119](https://dca-6301.atlassian.net/browse/D6KELE-119) || 360 px, EN and KO: `scrollWidth` = 360 (no horizontal scroll); with the controls on screen the pop-up stays inside the viewport | P |  || **Deferred (production, Q6)** for the partner side. Locally: no request from using the pop-up | B |  || **Deferred (production, Q6)** | B |  || **Deferred (production, Q6)** | B |  || **Deferred (production, Q6)** | B |  || **Deferred (production, Q6).** Local proxy: 20× Another one + Esc fired no new Agora token request (the join effect didn't re-run) | B |  || Code path checked: `FadeIn` → `useMotionSafe` → `useReducedMotion()`, instant when reduced. Visual check with the OS setting **deferred to the production test (Q7)** | — |  || Markup checked: `aria-live="polite"` + `aria-atomic="true"` around the starter. Listening test with Narrator/NVDA **deferred to the production test (Q7)** | — |  || Accessible name correct ("Conversation starter" / "대화 주제"), but the **visible tooltip renders off-screen** at x=0, y=−56 instead of over the button, so mouse users see no label on the icon-only button | F | [D6KELE-120](https://dca-6301.atlassian.net/browse/D6KELE-120) || Enter opens (focus on Close); Tab/Shift+Tab stay inside; Enter on Another one; Tab into chips, arrows, Space selects; Enter on Close returns focus to the button | P |  || Esc and the X both close it; focus returns to the starter button (its tooltip then opens on focus; a second Esc closes that) | P |  || `check:starters`: all checks pass, 0 warnings, 90 starters in 10 categories | P |  || Reopening keeps the same starter and topic | P |  || All 11 chips show a starter from their topic at once, `data-state=on` + `aria-checked=true`; clicking the active chip again changes nothing; labels follow the UI language | P |  || 25 presses, 25 unique starters | P |  || Food: 9 unique; the 10th (new round) wasn't the one on screen. Travel: 9 unique, none from Food | P |  || QA-NONE: Korean starters with UI Korean, English with UI English | P |  || QA-KO gets Korean starters (`lang="ko"`) with UI English and with UI Korean | P |  || QA-EN gets English starters (`lang="en"`) with UI English and with UI Korean; the title, buttons and chips follow the UI language | P |  |# Plan: Task 070, Conversation Starters QA in a real two-person video call (D6KELE-109)

**Status:** local pass run 2026-11-29 (see "Results"). 13 pass, 3 fail (2 new bugs), 2 deferred with the call cases (A-04, A-05), 5 deferred to the production call test (C-01 to C-05, Q6).

**Sources:** task files [068](068-conversation-starter-bank.md) (bank, D6KELE-107) and [069](069-call-conversation-starter.md) (call button, D6KELE-108), and their plans on the open branches. If the task files and the shipped code disagree, the task file is expected and the difference is a bug (or a spec change the team accepts).

## Readiness (2026-11-29)

| Task | Jira | What QA needs from it | State |
|---|---|---|---|
| 068 bank | D6KELE-107 | 90 starters in 10 categories, helpers, `check:starters` | PR #80 open (`task/068-conversation-starter-bank`) |
| 069 call button | D6KELE-108 | Button + pop-up in `AgoraCall` | Pushed (`task/069-call-conversation-starter`, `b0783ad`), **based on `main`, not on 068** |
| Dr. Kim review | D6KELE-116 | Korean starters reviewed (AC2) | To Do. **Blocks D6KELE-115** (Sprint 3 deployment) |

**Build under test:** neither branch is merged, and 069 isn't stacked on 068. The pass runs on a **local, never-pushed merge** of `origin/task/068-conversation-starter-bank` + `origin/task/069-call-conversation-starter` (clean merge, no conflicts). Record both commit SHAs in "Results". If either branch changes before merge, re-run the affected cases.

**Integration note (not a functional bug):** 069 ships its own `src/app/lib/conversationStarters.ts` (with `advanceStarter`, `poolExhausted`, `toStarterLanguage`), while 068 ships `src/lib/conversationStarters.ts`. After both merge there are two helper modules, and the call uses 069's. Raise in the #80 / 069 reviews; one module should remain.

## Decisions (ticket owner, 2026-11-29)

- **Q1:** tasks 068 and 069 are built first (by their own sessions); this QA runs after both are pushed.
- **Q2:** Dr. Kim's review is tracked as a release blocker: **D6KELE-116**, blocks D6KELE-115 (AC2).
- **Q3:** the screen-reader check uses **Windows Narrator or NVDA** instead of VoiceOver (no Mac available). The row records which one was used.
- **Q4:** the second participant (QA-KO) is the ticket owner, in a **Chrome Incognito window on the same PC** (separate login cookie; localhost is a secure context, so camera and mic work; Chrome shares the webcam between windows). QA-EN runs in a normal Chrome window.
- **Q5:** each failure gets a bug **drafted in this file**, approved by the ticket owner, then created in Jira and linked to D6KELE-97. Highest/High only for release blockers.
- **Q6 (team decision, 2026-11-29):** no Agora keys locally. Every case that doesn't need a connected call runs locally (the token request fails, but the call page and its controls still render). The connected-call cases, **C-01 to C-05**, run **on production (Plesk) after the Sprint 3 deployment** (D6KELE-115), with two test accounts, and their results are added to this file then. Until then they are **Deferred (production)**.
- **Q7 (ticket owner, 2026-11-29):** A-04 (Narrator/NVDA) and A-05 (reduced motion) are also done in that production session.

## Setup

1. **Build:** the local 068 + 069 merge above. Frontend: `npm run dev` from that tree.
2. **Servers:** local Docker MySQL + the backend (`docs/development.md`). Import `database-import-all-in-one.sql`, then `npm run migrate`.
3. **Agora:** the ticket owner puts the team's **dev** Agora App ID and certificate in the test backend's untracked `GG/Backend/.env` (`AGORA_APP_ID`, `AGORA_APP_CERTIFICATE`). Never committed, never pasted into chat or this file. Without them the token request fails, but the controls (and the starter button) still render, so the UI-only cases can run without a call.
4. **Accounts** (synthetic data only, local DB only):

   | Account | native → target | Used for |
   |---|---|---|
   | **QA-EN** | English → Korean | EN-native side |
   | **QA-KO** | Korean → English | KO-native side |
   | **QA-NONE** | *(none)* → Korean | Native-language fallback (S-03) |

   QA-EN and QA-KO are friends (accepted request). QA-EN schedules a meeting with QA-KO; both open `/call/<meetingId>` from Schedule.
5. **Browsers:** Chrome. QA-EN in a normal window, QA-KO in Incognito. 360 px = DevTools device toolbar, width 360. DevTools console open on both sides (Agora logs re-joins there).
6. **Set the UI language before joining.** Switching the EN/KO toggle during a call leaves and re-joins it (known issue K-1 below), which would hide real failures in the C cases.

## Test cases

Status: **P** pass · **F** fail (bug linked) · **B** blocked · **—** not run.

### S: Starter content and language

| ID | Case | Steps | Expected | Actual | Status | Bug |
|---|---|---|---|---|---|---|
| S-01 | EN-native sees English | QA-EN, UI English. In the call, open **Conversation starter** | A starter in **English** only, with an emoji, in a `lang="en"` element. No Korean text in the pop-up body | QA-EN gets English starters (`lang="en"`) with UI English and with UI Korean; the title, buttons and chips follow the UI language | P |  |
| S-02 | KO-native sees Korean | QA-KO, UI English (then repeat with UI Korean, set before joining) | The starter is in **Korean** both times (`lang="ko"`); only the chrome (title, buttons, chips) follows the UI language | QA-KO gets Korean starters (`lang="ko"`) with UI English and with UI Korean | P |  |
| S-03 | Fallback with no native language | QA-NONE (no `native_language`), UI Korean, then UI English | Starters follow the UI language: Korean, then English | QA-NONE: Korean starters with UI Korean, English with UI English | P |  |
| S-04 | No repeats over more than one full category | QA-EN. Pick one category chip (9 starters). Press **Another one** 9 times; note every starter. Press it once more. Then pick a second category and do the same for its 9 | The first 9 in a category are all different. The 10th starts a new round and isn't the one on screen. Switching category doesn't show starters from another category | Food: 9 unique; the 10th (new round) wasn't the one on screen. Travel: 9 unique, none from Food | P |  |
| S-05 | No repeats in "All" | **All** chip. Press **Another one** 25 times, noting ids or text | No starter repeats within the 25 (the "All" pool is 90) | 25 presses, 25 unique starters | P |  |
| S-06 | Topic chips | Click each of the 11 chips (All + 10 categories) | Each click shows a starter from that topic straight away; the active chip looks pressed (`aria-pressed`/`data-state=on`); clicking the active chip again changes nothing. Labels follow the UI language | All 11 chips show a starter from their topic at once, `data-state=on` + `aria-checked=true`; clicking the active chip again changes nothing; labels follow the UI language | P |  |
| S-07 | Starter kept on reopen | Close the pop-up, reopen it | The same starter is shown (no new pick on reopen); the chosen topic is kept | Reopening keeps the same starter and topic | P |  |
| S-08 | Bank validation | `cd GG/Frontend && npm run check:starters` | Passes: ≥ 80 starters, ≥ 8 categories, unique ids, ≤ 120 chars, emoji present | `check:starters`: all checks pass, 0 warnings, 90 starters in 10 categories | P |  |

### A: Accessibility

| ID | Case | Steps | Expected | Actual | Status | Bug |
|---|---|---|---|---|---|---|
| A-01 | Esc and close | Open the pop-up. Press **Esc**. Open again, click **Close (X)** | Both close it, and focus returns to the starter button | Esc and the X both close it; focus returns to the starter button (its tooltip then opens on focus; a second Esc closes that) | P |  |
| A-02 | Keyboard only | Mouse untouched: Tab to the button, Enter, Tab to **Another one**, Enter, Tab into the chips, arrow keys + Enter/Space, Esc | Every step works; focus is always visible (focus ring); focus returns to the button after Esc | Enter opens (focus on Close); Tab/Shift+Tab stay inside; Enter on Another one; Tab into chips, arrows, Space selects; Enter on Close returns focus to the button | P |  |
| A-03 | Accessible name + tooltip | Hover and focus the icon-only button | Tooltip "Conversation starter" / "대화 주제"; the button's accessible name is the same (DevTools → Accessibility) | Accessible name correct ("Conversation starter" / "대화 주제"), but the **visible tooltip renders off-screen** at x=0, y=−56 instead of over the button, so mouse users see no label on the icon-only button | F | [D6KELE-120](https://dca-6301.atlassian.net/browse/D6KELE-120) |
| A-04 | Screen reader announces the new starter | Narrator (or NVDA): focus **Another one** and press it 3 times | Each new starter is read out (polite live region), in the right language voice where available. Record which reader was used | Markup checked: `aria-live="polite"` + `aria-atomic="true"` around the starter. Listening test with Narrator/NVDA **deferred to the production test (Q7)** | — |  |
| A-05 | Reduced motion | Windows: Settings → Accessibility → Visual effects → Animation effects **off** (or DevTools → Rendering → `prefers-reduced-motion: reduce`). Press **Another one** | The new starter appears instantly (no fade). With motion on, a short fade | Code path checked: `FadeIn` → `useMotionSafe` → `useReducedMotion()`, instant when reduced. Visual check with the OS setting **deferred to the production test (Q7)** | — |  |

### C: The call stays intact

| ID | Case | Steps | Expected | Actual | Status | Bug |
|---|---|---|---|---|---|---|
| C-01 | Audio/video during heavy use, EN side | Both joined, talking. QA-EN opens the pop-up, presses **Another one** 20 times, switches 3 chips, closes it | QA-KO keeps seeing and hearing QA-EN without a freeze or drop; QA-EN's local and remote video keep playing. No Agora `leave`/`join` lines in QA-EN's console | **Deferred (production, Q6).** Local proxy: 20× Another one + Esc fired no new Agora token request (the join effect didn't re-run) | B |  |
| C-02 | Same, KO side | Repeat C-01 from QA-KO | Same as C-01, mirrored | **Deferred (production, Q6)** | B |  |
| C-03 | Mute with the pop-up open | QA-EN opens the pop-up, clicks **Mute**, speaks, **Unmute**, speaks | QA-KO stops hearing QA-EN while muted and hears again after. Note whether clicking Mute closes the pop-up (expected: closes, as an outside click; record actual) | **Deferred (production, Q6)** | B |  |
| C-04 | Camera with the pop-up open | Same with **Camera off/on** | QA-KO's view of QA-EN goes black and comes back | **Deferred (production, Q6)** | B |  |
| C-05 | Nothing is sent | DevTools Network on QA-EN while using the pop-up | No request besides the one `getUserProfile` read on page load; QA-KO sees nothing of QA-EN's starter | **Deferred (production, Q6)** for the partner side. Locally: no request from using the pop-up | B |  |

### L: Layout

| ID | Case | Steps | Expected | Actual | Status | Bug |
|---|---|---|---|---|---|---|
| L-01 | 360 px, no horizontal scroll | Both sides at 360 px, UI English then Korean, pop-up open with **All** and with the longest category label | `document.documentElement.scrollWidth` ≤ 360; the pop-up fits inside the viewport (16 px padding) | 360 px, EN and KO: `scrollWidth` = 360 (no horizontal scroll); with the controls on screen the pop-up stays inside the viewport | P |  |
| L-02 | Doesn't cover the remote video | 360 px and desktop width, pop-up open, page scrolled so the controls are near the bottom of the screen | The pop-up opens **below** the controls and doesn't cover the remote video. If there isn't room below, Radix flips it upward; record whether it then covers the remote video (accepted edge case in 069's plan if it only happens when the page is scrolled that way) | **Covers the remote video.** The pop-up is 466 px tall (EN) / 390 px (KO) because the 11 chips wrap, so there's never room below the controls and Radix flips it upward (`data-side=top`) over the remote video, and over the local one too in EN. Same at 360×900 | F | [D6KELE-119](https://dca-6301.atlassian.net/browse/D6KELE-119) |
| L-03 | Desktop placement | ~1280 px wide | Button sits with the other controls; the pop-up is below the row, not over either video | 1536×730 (laptop): flips upward over **both** videos, and its top edge is at −2 px (slightly off-screen) | F | [D6KELE-119](https://dca-6301.atlassian.net/browse/D6KELE-119) |

### R: Regression

| ID | Case | Steps | Expected | Actual | Status | Bug |
|---|---|---|---|---|---|---|
| R-01 | Chat prompt panel | QA-EN → Chat with QA-KO → open the prompts panel, in English and Korean, at 360 px | 10 category tabs (scroll sideways), each with its prompts in English + Korean; **Send** sends the English text; **Edit** puts it in the input | Send posts the English text; the panel opens with 10 topic tabs × 9 cards; X closes it; no horizontal scroll at 360 px; EN and KO | P |  |
| R-02 | Chat empty state | A chat with no messages | The empty-state prompt list shows and works the same way | Empty state: 10 topic tabs (scroll sideways) × 9 cards each, English + Korean lines; Edit puts the English text in the input; EN and KO | P |  |

## Known issues (found before the pass)

| ID | Issue | Impact | Bug |
|---|---|---|---|
| K-1 | `AgoraCall`'s join effect depends on `t` (the language function), so switching the UI language during a call **leaves and re-joins** the channel. Pre-existing, not caused by 068/069 | Users who toggle EN/KO mid-call drop out for a moment. Testers must set the language before joining | [D6KELE-121](https://dca-6301.atlassian.net/browse/D6KELE-121) |

## Bugs (approved by the ticket owner and filed 2026-11-29, linked to D6KELE-97)

### BUG-1 → D6KELE-121 (from K-1): Switching the UI language during a video call re-joins the call

- **Type / priority:** Bug · Medium (not a release blocker: the call comes back by itself)
- **Steps:** join a call with a partner; click the EN/KO toggle.
- **Expected:** only the UI text changes; the call isn't interrupted.
- **Actual:** the Agora effect in `AgoraCall.tsx` lists `t` in its dependencies; `LanguageProvider` recreates `t` on each language change, so the effect's cleanup runs (`leave`) and it joins again.
- **Suggested fix:** keep `t` out of the effect's dependencies (read it through a ref), or memoize `t` per language. Not part of this QA.
- **Link:** relates to D6KELE-97.

**Confirmed in the pass:** with the call page open, switching EN → KO fired a new `POST /api/v1/agora/token` (the join effect re-ran), while 20 presses of *Another one* fired none.

### BUG-2 → D6KELE-119 (L-02, L-03): The conversation starter pop-up covers the remote video

- **Type / priority:** Bug · High (the call screen's main content is hidden while the pop-up is open; task 069 says it must not cover the remote video)
- **Steps:** in a call, open **Conversation starter**, at 360 px (any phone height) or on a ~730 px-tall laptop window.
- **Expected:** the pop-up opens below the controls and leaves both videos visible (069 plan: `side="bottom"`).
- **Actual:** the pop-up is ~466 px tall (English) / ~390 px (Korean) because the 11 topic chips wrap onto 6–7 rows, so there's never room below the controls; Radix flips it to `side="top"` and it covers the remote video (and the local one in English). On a 1536×730 window its top edge is at −2 px.
- **Suggested fix:** put the chips in one horizontally scrolling row (as the Chat prompt panel does), which makes the pop-up ~220 px; or move the topics into a select. Re-test L-01 to L-03.
- **Evidence:** screenshot at 360×720 (attach to the Jira bug).
- **Link:** relates to D6KELE-97; found in D6KELE-108's build.

### BUG-3 → D6KELE-120 (A-03): The starter button's tooltip renders off-screen

- **Type / priority:** Bug · Medium (the button is icon-only; its accessible name is correct, so screen readers are fine, but mouse users see no label)
- **Steps:** in a call, hover or focus the **Conversation starter** button.
- **Expected:** the tooltip "Conversation starter" / "대화 주제" appears next to the button.
- **Actual:** the tooltip is rendered (`data-state=instant-open`, visible, opacity 1) at x=0, y=−56: above the top-left corner of the viewport.
- **Likely cause:** `TooltipTrigger asChild` wraps `PopoverTrigger asChild` on the same button, so the tooltip's floating element has no measured anchor. Wrapping the trigger differently (e.g. Tooltip around a span, or `PopoverAnchor`) should fix it; verify by hovering.
- **Link:** relates to D6KELE-97; found in D6KELE-108's build.

## Korean copy review

Tracked in **D6KELE-116** (blocks D6KELE-115). Its result is recorded here when Dr. Kim replies.

## Results

**Local pass, 2026-11-29.** Build: local merge of `task/068-conversation-starter-bank` @ `87499c8` + `task/069-call-conversation-starter` @ `b0783ad` (never pushed). Docker MySQL + backend, no Agora keys (Q6), Chrome at 1536×730 and at 360 px (same-origin 360 px iframe). Tester: Claude Code (agent) driving Chrome as QA-EN / QA-KO / QA-NONE.

| Group | Pass | Fail | Deferred (production) |
|---|---|---|---|
| S (content, language) | 8 | 0 | 0 |
| A (accessibility) | 2 | 1 | 2 (A-04, A-05) |
| C (call intact) | 0 | 0 | 5 |
| L (layout) | 1 | 2 | 0 |
| R (Chat regression) | 2 | 0 | 0 |
| **Total (23)** | **13** | **3** | **7** |

**Bugs filed:** D6KELE-119 (pop-up covers the remote video, High), D6KELE-120 (tooltip off-screen, Medium), D6KELE-121 (language switch re-joins the call, Medium, pre-existing).

**Still to do (production, after D6KELE-115):** C-01 to C-05, A-04 and A-05, by the ticket owner with two test accounts. Re-run L-01 to L-03 and A-03 when D6KELE-119 / D6KELE-120 are fixed.
