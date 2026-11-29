# Task 072 plan — level-up banner and XP split on the tutor summary (D6KELE-79)

Status: **approved by the ticket owner (Davis Ryan), 2026-11-24.** Task: [072-tutor-levelup-xp-split.md](072-tutor-levelup-xp-split.md).

## Decisions

| # | Question | Options | Decision |
|---|---|---|---|
| D1 | Where does the level-up come from? | (a) Frontend reads `learning.level` from `GET /api/dashboard/summary` when the chat loads and after `/end`. (b) `/end` returns `levelBefore` / `levelAfter`. | **(b), over the whole session.** Per-message XP can cross a level mid-chat, not only the bonus. With (a), a reload mid-session moves the starting level, so the crossing is missed, and it costs an extra dashboard call. `/end` takes the session's total `xpEarned` (messages + bonus) back off the account with `levelBeforeXp()`, the inverse of `addXpToLevel()`. No schema change. |
| D2 | When does the split show? | Always at 5+ messages / only when `bonusXp > 0` | **Only when `bonusXp > 0`** (the existing UI rule). A 5+ message session on a capped day earns no bonus and shows the total only. "+0 XP session bonus" would mislead. Old recaps have no `bonusXp` and show the total only. |
| D3 | "Banner once" | — | Browsers keep `history.state` across a reload, so `TutorSummary` copies `levelUp` into component state and then replaces the history entry with `state: null`. A reopen from history is a new navigation with no state. |

## Changes

**Backend**
- `Service/gameConfig.js`: `levelBeforeXp(xp, level, amount)`, pure, floor at level 1.
- `Service/tutorService.js`: `addAccountXp` returns the new `{ xp, level }`. `endSession` returns
  `{ session, levelBefore, levelAfter }` for a completed session (reads the account when there's no bonus).
  `buildRecap` writes `stats.bonusXp` (default 0).

**Frontend**
- `api/tutor.ts`: `stats.bonusXp?`; `endSession` returns `levelBefore?` / `levelAfter?`.
- `summaryDisplay.ts`: reads `stats.bonusXp` through the type (no loose cast). New `levelUpState()` builds
  the router state only when the level went up.
- `TutorChat.tsx`: End passes `levelUpState(...)` as router state.
- `TutorSummary.tsx`: shows the banner once (D3).

**Docs**: api.md `/end` row; tutor-scenarios.md 5.1 table and 5.2 example.

## Tests

- `gameConfig.test.js`: `levelBeforeXp` (no crossing, exact boundary, one and two levels, level-1 floor,
  zero and negative amounts, round trips with `addXpToLevel`).
- `tutorService.test.js`: `buildRecap` writes `bonusXp` and defaults it to 0.
- `tutor.http.test.js` (DB): `bonusXp` is 10 at 5 messages, 0 at 4, and 3 when trimmed by the cap;
  `levelBefore`/`levelAfter` are 1→2 when the bonus crosses the level, 1→2 when message XP crossed it
  (no bonus), 3→3 with no crossing, and absent for an abandoned session.
- Manual: both servers, EN/KO at 360 px (results below).

## Risks

- `levelBefore` treats all of the session's XP as the most recent gain. If a game levelled the account
  up mid-session, the banner still reports this session's crossing correctly, because only this
  session's XP is removed.
- The recap stays `version: 1`: `bonusXp` is an added optional field, and readers ignore unknown fields.

## Results (2026-11-24)

- Backend, Node 22 against a fresh MySQL 8 (CI's import + `npm run migrate`): `npm run verify`:
  syntax 251/251 files, **868/868 tests pass** (DB tests included). `npm run lint`: clean.
- Frontend: `npm run lint` passes. `npm run build` passes. `tsc --noEmit`: 63 errors, the same
  count as `main` before this change (Known issues), and none in the tutor files.
- Manual, both servers, seeded sessions with no corrections (so `/end` makes no AI call; no Gemini key):
  - EN desktop: a 5-message session ending at 495 → 505 XP shows "10 XP from messages + 10 XP session
    bonus" and "Level up! You reached level 2." `history.state` is cleared at once. After a reload or
    reopen there's no banner, and the split stays.
  - KO 360 px: a 4-message session shows "+8 XP" only, no split, no banner. A 5-message crossing
    session shows "메시지 10 XP + 세션 보너스 10 XP" and "레벨 업! 2레벨이 되었어요." No horizontal
    overflow (scrollWidth 360). Reopening shows no banner.

## Known limitation

Two tutor sessions open at once: if session A's bonus crosses a level and session B is ended later,
B's XP is removed from an account that is already past the boundary, so B can show the banner too.
B's XP did count toward the level, so this is acceptable. Fixing it would need the level stored at
session start (a schema change).
