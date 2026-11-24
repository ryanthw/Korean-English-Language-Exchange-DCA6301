# Plan: Task 053, responsive clipping audit and fixes (D6KELE-89)

**Status:** approved by the ticket owner (2026-11-22) and implemented; see "Results" below. Audit: [`docs/design/responsive-audit.md`](../design/responsive-audit.md).

## Findings (audit pass 1, 2026-11-22)

I measured 14 static routes × 9 sizes × EN/KO with a same-origin iframe harness (saved in the audit doc so it can be re-run), then checked anything it flagged by eye. The test account had a completed profile but no partners, game stats or meetings.

**The app is in better shape than the ticket assumed.** At every width from 360 to 1440, in both languages, no route scrolls sideways or clips a control. Most suspects from the code read did not reproduce, including the known Discover clipping (also clean at 320×568 and 1024×600). What does fail:

| ID | Problem | Where | Starts at |
|---|---|---|---|
| **L1** | Centered-flex overflow: the wrapper is `size-full flex items-center justify-center` inside a scroll area. When the content is taller than the screen, it overflows **upward** where scrolling can't reach, so the heading and the first controls can't be reached | `Login.tsx:64`, `Register.tsx:77`, `Games.tsx:751`, `Games.tsx:1935` | heights ≲ 420 px (landscape phones, 740×360 / 844×390) |
| **M1** | Modals with no height cap or scroll: on a short screen the bottom buttons fall off-screen | `Games.tsx:1196`, `Games.tsx:1828`, `PostcardHub.tsx:911` (likely); `Translator.tsx:58` and the 3 confirm dialogs (low risk) | short heights, to confirm by opening each one |
| **S1** | Schedule week toolbar doesn't wrap | `Schedule.tsx` ~700–720 | **320 px** only, below the 360 px spec |

Not yet audited, because they need data or hardware the test account doesn't have. These are listed as "—" or "to confirm" in the audit: `/chat/:partnerId`, `/call/:meetingId`, `/tutor/:sessionId(/summary)`, the Games/ViewProfile stat grids (M5), and the on-screen keyboard (M6, real device).

## Proposed fixes (after approval)

All are layout-only class changes in the existing style. No new components, strings, tokens, API or data changes.

1. **L1: one pattern, 4 places.** Keep the scroll area on the outer wrapper and center with auto margins on the child, so overflow goes downward and stays scrollable:
   `size-full overflow-y-auto flex p-6 …` + child `m-auto w-full max-w-…`.
   (Auto margins collapse to 0 when there's no free space, unlike `justify-center`.) `Login.tsx` also gets `overflow-y-auto`, which it lacks today. This is the same pattern as the Schedule modal (`Schedule.tsx:989–993`), which already passes.
2. **M1: modal panels.** Overlay gets `overflow-y-auto`, and the panel gets `my-auto max-h-[calc(100dvh-2rem)] overflow-y-auto`. Again, this copies the Schedule modal. The Games overlays also go from `p-6` to `p-4 sm:p-6`, as the ticket suggests. Each modal gets opened at 740×360 before and after the change.
3. **S1 (optional, see Q1):** let the toolbar wrap (`flex-wrap gap-2`) and give the date input `min-w-0`.
4. **Pending rows:** seed local test data (a partner, a meeting, game stats; scripted through the API, not committed) and finish the "—" rows. Anything that needs a design decision or more than about a day goes into a follow-up ticket instead of this PR (Q2).

## Decisions (ticket owner, 2026-11-22)

| # | Question | Decision |
|---|---|---|
| D1 | Q1: fix S1 at 320 px? | **Yes**, as a two-class fix. 320 px is not added as an audit column |
| D2 | Q2: real-device keyboard (M6) and the Agora call screen | **Left as they are for now.** They stay "to confirm" in the audit and don't block this PR. No follow-up ticket yet |
| D3 | Q3: leftover points | **Keep 3 points.** Spend the time on the pending rows with seeded local test data |
| D4 | AC1 for M6/M9 (2026-11-24) | **Waived.** AC1 asks every row to pass or link a follow-up ticket; the ticket owner waived that for M6 and M9 at merge time. No follow-up ticket |

## Questions for the ticket owner (answered above)

- **Q1: 320 px.** The spec minimum is 360 px, and S1 only fails below it. **Recommendation:** fix it anyway (two classes, no risk), but don't add 320 to the audit columns.
- **Q2: rows the browser can't check.** Real-device keyboard testing (M6) and the Agora call screen need a phone and two accounts in a call. **Recommendation:** run them as a short paired session, and record any failure as a follow-up ticket rather than blocking this PR.
- **Q3: scope is smaller than the 3 points.** With few real bugs, should the leftover time go to the pending rows (recommended), or should the ticket be re-pointed to 2?

## Verification

- Re-run the harness on all routes in EN and KO, and paste the clean result into the audit's Status line.
- Open every modal in M1 at 740×360 and 360×640, and confirm its close and primary buttons can be reached.
- `cd GG/Frontend && npm run lint` (must pass) and `npm run verify`. `verify` already fails on `main` with 63 pre-existing `tsc` errors, so I'll diff the list and confirm the count doesn't grow.
- Check by eye at 360 px, EN and KO, for every changed page.

## Risks

- `m-auto` changes how a page looks when it fits. Login, Register and Games should still look centered on desktop; I'll compare screenshots before and after at 1280×800.
- The harness flags controls covered by the bottom nav before scrolling. These are filtered out in the doc's criteria; review them by eye.

## Notes (outside this ticket's scope)

- `POST /api/v1/create-profile` without `profession` returns **500** ("Field 'profession' doesn't have a default value"), not a 400 validation error. Suggest a backend ticket.

## Results (2026-11-22)

**Method.** Two local test accounts with seeded data (partner, chat with a long word and a URL, postcard, meeting, game results, a live and a completed tutor session). The data was created through the local API by a script that isn't committed. Headless Chrome via DevTools Protocol, 19 routes × 9 sizes × EN/KO, plus 8 modals opened by script at 3 short sizes. Full table: [`docs/design/responsive-audit.md`](../design/responsive-audit.md).

**Fixes** (layout classes only; no strings, tokens, API or data changes):

| ID | File | Change |
|---|---|---|
| L1 | `Login.tsx`, `Register.tsx`, `Games.tsx` (menu + result screens) | `items-center justify-center` → `flex overflow-y-auto` wrapper + `m-auto` child, so tall content overflows downward and can be scrolled |
| M1/M2 | `Translator.tsx`, `PostcardHub.tsx` | Panel capped at `calc(100dvh-2rem)`. The Translator's header stays fixed and its body scrolls; the postcard panel scrolls as a whole |
| M3 | `Games.tsx` challenge + team modals | Overlay `p-4 sm:p-6`; panel capped at the viewport with `overflow-y-auto` |
| S1 | `Schedule.tsx` | Week toolbar `flex-wrap`; the invisible centring spacer is `hidden sm:block` (D1) |
| C1 (new) | `Chat.tsx` | Message text gets `break-words` (same as the tutor bubble) |
| C2 (new) | `AgoraCall.tsx` | Call controls row gets `flex-wrap` |

C1 and C2 only appeared once the account had a chat and a meeting.

**Before/after evidence.** On the unfixed code, the modal script found the Translator's Close/Translate and the postcard's header buttons/Translate unreachable at 740×360 and 844×390. After the fixes, all 24 modal checks and all 342 route × size × language cells pass. (`/create-profile` redirects to `/home` once a profile exists; it passed earlier on a profile-less account.) Schedule at 320×568: no sideways scroll, both week buttons on screen, EN and KO. Desktop 1280×800: Login stays centred (115 px above and below); Register and Games are taller than the area, so they now start 24 px from the top and scroll, where before their top was cut off.

**Checks.** `npm run lint` passes. `npm run build` passes. `tsc --noEmit`: 63 errors, the same set as `main` (diffed), none in the changed files. `npm run verify` therefore fails exactly as it does on `main`.

**Not done (D2):** M6 (on-screen keyboard) and M9 (a live call) still need a real device.

**Out of scope, noticed:** `POST /api/v1/create-profile` without `profession` returns 500 instead of 400. Suggest a backend ticket.
