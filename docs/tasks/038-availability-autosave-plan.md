# Plan — Task 038: availability autosave (D6KELE-69)

Status: **agent-proposed; D1–D3 decided by the ticket owner, Ryan Walker, 2026-11-09 (all as recommended: D1a, D2a, D3b). Plan approved.**

## Findings

1. **Cause confirmed as the ticket describes it.** `loadMine()` (`Schedule.tsx:99`) sets `loadAvail` to true, then to false in `finally`, whether the load worked or not. The autosave effect (`Schedule.tsx:463`) runs whenever `loadAvail` is false and `myKeys` or `userId` changes. It has no idea whether the grid holds loaded data or user edits. So the first time loading finishes, it always PUTs: the loaded slots on success, or `[]` on failure.
2. **A second trigger: switching language reloads availability.** `useLanguage().t` is a new function on every render of `LanguageProvider` (`LanguageContext.tsx:37`), and `loadMine` depends on `t`. So a language switch changes `loadMine`, re-runs the load effect (`Schedule.tsx:121`) and reloads the grid. Today that reload is followed by another autosave PUT, and a failed reload wipes the data the same way. It also discards an edit made less than 600 ms before the switch: the reload's `loadAvail = true` cancels the pending save timer.
3. A save during an edit has a race if we use a "dirty" flag that's cleared after the PUT. If the user edits while a PUT is in flight, clearing the flag when that PUT resolves would skip the newer edit. Comparing against a **snapshot of the last saved/loaded slots** avoids that, and it also covers the ticket's optional "skip the PUT when nothing changed".
4. Failed autosaves are silent today (`catch {}` with "retried on next change"). Not in the ticket's scope; noted under D3.
5. Only `Schedule.tsx` writes availability, so there are no other writers to keep in sync.
7. **Found while testing: the load error never reached `Schedule.tsx`.** `getUserAvailability` (`src/api/availabilityApi.ts`) caught every error and returned `[]`. So the "Could not load your availability" toast in `loadMine` never showed, and a failed load looked exactly like "no availability". With only the autosave fix, nothing is saved on load, but the user's first painted cell would still PUT a one-slot list over everything they had. Fix: `getUserAvailability` now throws. Its only other caller, the partner view in the schedule modal (`Schedule.tsx:216`), already catches and falls back to an empty set, so that view behaves as before.
6. The frontend has no unit test runner (`build`, `typecheck`, `verify`, `lint` only). As in task 035, verification is lint + verify + a manual Chrome check of the network requests.

## Decisions

| # | Question | Options | Recommendation |
|---|---|---|---|
| D1 | What the availability card shows when the load fails | (a) Replace the grid with an error message and a **Retry** button: "Could not load your availability." / "내 일정을 불러오지 못했습니다." + "Retry" / "다시 시도" (existing wording in the app). "Schedule a meeting" is disabled until a load succeeds. (b) Show the empty grid read-only with an error banner and Retry above it | **(a)**. An empty grid looks like "no availability set", which is exactly the wrong message. Hiding it also makes edits impossible, so nothing can be saved over unknown data. The schedule modal compares your slots with your partner's, so it's disabled while yours are unknown |
| D2 | Stop the reload on language switch (finding 2) | (a) Include it: `loadMine` reads `t` through a ref so it only depends on `userId`. It's a few lines in the same component. (b) Leave it, and note it | **(a)**. With the main fix the reload no longer writes anything, but it still flickers the spinner and can drop an edit made within 600 ms of switching. It's in the same load path the ticket is about |
| D3 | Failed autosave stays silent | (a) Leave as is (out of scope), note it. (b) Show an error toast "Could not save your availability" / "가능 시간을 저장하지 못했습니다" when the PUT fails | **(b)**. It's one line, and since failures now leave the snapshot unchanged, the next edit retries the save. A user who thinks their slots saved when they didn't is the same kind of silent data loss this ticket fixes. Pick (a) if you'd rather keep the diff to the ticket's letter |

## Implementation (after approval)

All in `GG/Frontend/src/app/components/Schedule.tsx`:

1. **Load state.** Replace the implicit "loaded" meaning of `loadAvail === false` with an explicit `availStatus: 'loading' | 'ready' | 'error'` (keeping the existing `loadAvail` spinner behaviour), and a `savedSnapshotRef` holding the last loaded or saved slots as a string (sorted grid keys joined). `loadMine`:
   - start: `availStatus = 'loading'`;
   - success: `setMyKeys(loaded)`, `savedSnapshotRef = snapshot(loaded)`, `availStatus = 'ready'`;
   - failure: the existing toast, `availStatus = 'error'`. `myKeys` is not touched.
2. **Autosave.** The effect returns early unless `availStatus === 'ready'` and `snapshot(myKeys) !== savedSnapshotRef.current`. The 600 ms debounce stays the same. After a successful PUT, `savedSnapshotRef = ` the snapshot that was sent (not the current one, so an edit made during the request still saves). On failure: D3.
3. **Error UI (D1).** When `availStatus === 'error'`, the grid area shows the message + a Retry button (`loadMine()`), styled with the existing button classes in this file. "Schedule a meeting" is disabled unless `availStatus === 'ready'`.
4. **Language switch (D2a).** `loadMine` reads `t` from a ref, with dependencies `[userId]`.

5. **`getUserAvailability` throws on failure** (finding 7) instead of returning `[]`.

The pure snapshot helper goes in `GG/Frontend/src/lib/scheduleAvailability.ts` next to `gridKeysToApiSlots` (`availabilitySnapshot(keys: Set<string>): string`).

No backend, API, or schema change.

## Verification

- `cd GG/Frontend && npm run lint` and `npm run verify` (no new errors compared with `main`).
- Manual, both servers running, Chrome DevTools Network tab, with a throwaway account that has a few slots saved:
  - AC1: open `/schedule` and wait 2 s → only the `GET …/availability`, no PUT. Switch EN↔KO → no new GET or PUT (D2).
  - AC2: block `…/availability` with DevTools request blocking and reload → error + Retry shown, no PUT. Unblock → Retry loads the slots. Reload → the slots are unchanged.
  - AC3: paint 3 cells → exactly one PUT about 600 ms after the last cell; reload shows them. Paint a cell and paint it back → no PUT (snapshot equal).
  - D3: block only the PUT, then edit → error toast. Unblock and edit again → the PUT saves both changes.
  - AC4: error state and toast in EN and KO at 360 px (same-origin iframe, as in task 035), with no horizontal scroll.

## Risks

- `availStatus` replaces some uses of `loadAvail` in the JSX. I'll keep the spinner and the button-disable behaviour identical apart from the new error state.
- A user who has never set availability gets `[]` from a successful load; that's `'ready'` with an empty snapshot, and their first paint saves as today.

## Results (2026-11-09)

Implemented as planned, plus finding 7.

- `npm run lint`: passes.
- `npm run verify`: build passes. `tsc` reports the same 63 errors on this branch as on `main` (compared file by file); none are new. Two of them are in `Schedule.tsx` lines 375/379, in the meeting-creation code this task doesn't touch.
- **Manual, Chrome, both dev servers, throwaway user (`t038a.*@example.test`) with 3 seeded slots.** Requests were read from the network log. A failing GET/PUT was simulated by patching the page's `XMLHttpRequest` to send that one request to an unreachable host, then reopening the page through in-app navigation. That's equivalent to DevTools request blocking.
  - **AC1:** reloading `/schedule` sends only `GET …/availability`; no PUT after 3 s.
  - **D2:** switching EN→KO sends no request.
  - **AC3:** drag-painting Tue 11–13 sends exactly one PUT; the DB then has 6 slots.
  - **AC2:** with the GET failing, the card shows "내 일정을 불러오지 못했습니다." and 다시 시도 (Retry), with no grid. "Schedule a meeting" is disabled and no PUT is sent. After unblocking, Retry loads all 6 slots, still with no PUT; the DB is unchanged.
  - **D3:** with the PUT failing, painting a cell shows the toast "가능 시간을 저장하지 못했습니다". After unblocking, one more paint sends one PUT that saves **both** cells (8 slots).
  - **Snapshot:** painting a cell then double-clicking it off within 600 ms sends no PUT. Removing a saved cell sends one PUT.
  - **AC4:** in a 360 px same-origin iframe, the error state fits in KO and EN with no horizontal scroll (`scrollWidth` 356). Switching language keeps the error state (no reload, D2).
- Before finding 7's fix, the failing-GET run showed an empty, editable grid with no error. That's how the swallowed error was found.

**Not run:** nothing else; there's no backend change.

## Review fixes (PR #45, 2026-11-09)

Review by brocks23 (changes requested). Decision R4 by the ticket owner, Ryan Walker, 2026-11-09 (as recommended); the rest are fixes with no open choice.

| # | Comment | Fix |
|---|---|---|
| R1 | A 2xx body that isn't an array still became `[]` | `getUserAvailability` throws `Unexpected availability response`, so the load lands in the error state |
| R2 | No stale-response guard in `loadMine`; a `userId` change kept the old grid | A load counter drops responses from older loads. A different `userId` clears the grid, the saved snapshot and any pending edit before loading. A late save only updates the snapshot if the grid still belongs to the user it saved for |
| R3 | A pending debounced save was dropped when the grid reloaded | The pending edit is kept in a ref. `loadMine` sends it before reloading (same user only), and leaving the page sends it on unmount. Since D2, the only reloads are a `userId` change and Retry, but leaving the page within 600 ms of an edit lost it before this fix |
| R4 | A failed partner load in the scheduling modal read as "no availability" | **Decided: error + Retry.** The modal shows "Could not load this friend's availability." / "상대의 가능 시간을 불러오지 못했습니다." with a Retry (다시 시도) link in place of the "No availability" note |
| minor | With no `userId` the grid was editable but never saved | The grid shows only once a load succeeded (a spinner before that). `/schedule` is behind `RequireAuthLayout`, so this shouldn't happen in practice |
| minor | Failed autosaves stacked toasts | The save-error toast has a fixed id, so repeats replace it. The save still retries on the next edit (D3) |

### Results (2026-11-09)

- `npm run lint`: passes. `npm run build`: passes. `tsc`: 63 errors, the same as on `main` (the 2 in `Schedule.tsx` are in the untouched meeting-creation code).
- **Manual, Chrome, both dev servers**, throwaway users `t038r.*@example.test` (ids 1708, 1709). Requests were logged and faults injected by patching the page's `XMLHttpRequest.open`, with in-app navigation:
  - AC1 (regression): opening Schedule sends only the GET; the 3 seeded slots show.
  - R3: painting a cell and leaving the page 100 ms later sends one PUT; the slot is saved.
  - R1: a GET answered with the app's HTML page (200) shows the error + Retry, no grid, no PUT, "Schedule a meeting" disabled. Retry loads all slots with no PUT.
  - Minor (toasts): two failing PUTs show one toast. The next successful save includes every edit made while saves failed.
  - R4: with the partner's GET failing, the modal shows the error + Retry and not the "No availability" note. Retry loads the partner's slots.
  - AC4: in a 360 px same-origin iframe, the main error state and the modal's partner error fit in KO with no horizontal scroll (`scrollWidth` 356).
- **Not run manually:** R2 (needs the account to change without the page unmounting, which the app's login flow doesn't do). It's covered by reading the code only.

## Self re-review fixes (2026-11-11)

A second review (`/code-review`, plus checking each finding against the code) before merge. No open choices; all are fixes.

| # | Finding | Fix |
|---|---|---|
| S1 | On an account switch, the autosave effect ran once with the previous account's grid still `ready` and queued it as a pending save for the **new** account; Retry (via `loadMine`'s flush) or leaving the page would PUT it | Autosave queues nothing until the new account's slots have loaded (`sentSnapshotRef` is `null` until then). The flush in `loadMine` is removed: since D2 it never had a real edit to send. This replaces R3's "`loadMine` sends it before reloading"; leaving the page still sends a pending edit |
| S2 | Undoing an edit while its PUT was in flight was never saved (the grid was compared with the last **confirmed** save), and two PUTs could overlap and land out of order | Saves run one at a time (`savingRef`); an edit made during a save is sent when it finishes. Autosave compares the grid with the last grid **sent** (`sentSnapshotRef`); a failed save resets it to the last confirmed save, so the next edit retries (D3 unchanged) |
| S3 | `?partnerId=…&open=1` opened the scheduling modal after a failed load, showing the user as having no free times | The link waits for a successful load; after a failed load it opens once Retry succeeds |
| S4 | Failed Retries stacked load-error toasts; comments claimed the unmount flush covers closing the tab | Load toast has a fixed id. Comments now say it covers in-app navigation only (React doesn't run cleanups on tab close or reload) |

Dismissed: "the page spins forever when `userId` is null". `/schedule` is behind `RequireAuthLayout`, so that only lasts until auth resolves.

### Results (2026-11-11)

- `npm run lint`: passes. Build: passes. `tsc`: 63 errors, the same as `main` (the 2 in `Schedule.tsx` are the untouched meeting-creation lines).
- **Manual, Chrome, both dev servers**, throwaway users (ids 2626, 2627; deleted afterwards) with 3 seeded slots and an accepted friendship. Requests logged and faults injected by patching the page's `XMLHttpRequest` (PUTs held 2 s, or sent to an unreachable host), with in-app navigation; cells edited by dispatching `mousedown`/`mouseup` (add) and `dblclick` (remove):
  - AC1 (regression): opening Schedule sends only the GET.
  - S2 undo: add a cell, then remove it while its PUT (5 slots) is held. A second PUT (4 slots) is sent the moment the first finishes; the server ends with 4, matching the grid. Before the fix, the undo sent nothing.
  - S2 overlap: a second edit whose debounce ends while the first PUT is held is sent only after it finishes (PUT 5, then PUT 6); the server ends with 6.
  - D3 (regression): two failing saves show one toast; the next edit's PUT carries every edit and saves.
  - S3: with the GET failing, `/schedule?partnerId=…&open=1` shows the error + Retry, "Schedule a meeting" disabled, no modal, no PUT. Two failed Retries leave one load toast. When Retry succeeds, the modal opens for the partner and the link is cleared; still no PUT.
  - R3 (regression): an edit followed by in-app navigation 100 ms later sends one PUT; the slot is saved.
  - D2 (regression): switching EN↔KO on Schedule sends no request.
- **Not run manually:** S1 (the app never changes account without unmounting the page), covered by reading the code. 360 px layout not re-checked: no layout change in this round.
