# Plan — Task 038: availability autosave (D6KELE-69)

Status: **agent-proposed; awaiting decisions D1–D3 from the ticket owner, Ryan Walker.**

## Findings

1. **Cause confirmed as the ticket describes it.** `loadMine()` (`Schedule.tsx:99`) sets `loadAvail` to true, then to false in `finally`, whether the load worked or not. The autosave effect (`Schedule.tsx:463`) runs whenever `loadAvail` is false and `myKeys` or `userId` changes. It has no idea whether the grid holds loaded data or user edits. So the first time loading finishes, it always PUTs: the loaded slots on success, or `[]` on failure.
2. **A second trigger: switching language reloads availability.** `useLanguage().t` is a new function on every render of `LanguageProvider` (`LanguageContext.tsx:37`), and `loadMine` depends on `t`. So a language switch changes `loadMine`, re-runs the load effect (`Schedule.tsx:121`) and reloads the grid. Today that reload is followed by another autosave PUT, and a failed reload wipes the data the same way. It also discards an edit made less than 600 ms before the switch: the reload's `loadAvail = true` cancels the pending save timer.
3. A save during an edit has a race if we use a "dirty" flag that's cleared after the PUT. If the user edits while a PUT is in flight, clearing the flag when that PUT resolves would skip the newer edit. Comparing against a **snapshot of the last saved/loaded slots** avoids that, and it also covers the ticket's optional "skip the PUT when nothing changed".
4. Failed autosaves are silent today (`catch {}` with "retried on next change"). Not in the ticket's scope; noted under D3.
5. Only `Schedule.tsx` writes availability, so there are no other writers to keep in sync.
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
