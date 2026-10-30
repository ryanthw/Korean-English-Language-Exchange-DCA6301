# Task 019 plan — Inline Accept/Decline on "Up next" pending requests (frontend)

Status: **agent-proposed; implemented in PR #23 and approved in its review (2026-10-30), with the changes listed at the end.**

Task: Jira **D6KELE-51** "Inline accept/decline for pending requests - Frontend" (Epic D6KELE-4, Sprint 1). No `docs/tasks/019-*.md` task file; the scope is the ticket plus [features/home-dashboard.md](../features/home-dashboard.md) → "Integration contract (Sprint 1)" → "Endpoints" (last paragraph). Blocked for **release** (not for building) by D6KELE-52 (task 001b: `self('body.userId')` on the six routes).

Branch: `task/019-inline-accept-decline`. Origin had task branches up to 018 when this was written, so 019 is the next free number. Re-check with `git ls-remote --heads origin 'task/*'` before pushing.

## What the code does today (findings)

1. **The slot is reserved.** `UpNextCard.tsx` renders each `pending.items` row as `<li>` with a `Link` (avatar + sentence, `min-w-0 flex-1`) and an empty `<div data-slot="item-actions" className="flex shrink-0 items-center gap-2" />`. `onChanged` is already in the props and unused (task 013).
2. **Six existing calls, three different failure styles** (the API modules are shared, so I won't change them):

   | Call | Returns | On failure |
   |---|---|---|
   | `friendsApi.acceptFriendRequest(id: number, userId)` / `rejectFriendRequest` | `{ message? }` | **throws** |
   | `challengesApi.acceptChallengeApi(id: string, userId)` / `declineChallengeApi` | `boolean` | `false` |
   | `teamsApi.acceptTeamInvite(id: number, userId)` | `{ team? } \| null` | `null` |
   | `teamsApi.declineTeamInvite(id: number, userId)` | `boolean` | `false` |

   `userId` is a string from `useAuth()`; each call does `Number(userId)` itself. Challenge ids are strings in these calls but `number` in `PendingItem`, so the card passes `String(item.id)`.
3. **Prior art for the UX:** `MyPartners.tsx` (`acceptFriendRequest` + `toast.success/error`, `actingRequestId` state) and `Games.tsx` (challenge accept/decline toasts). I'll reuse their EN/KO strings where they exist ("Request accepted / 요청을 수락했습니다", "Request declined / 요청을 거절했습니다", "Challenge accepted / 대결을 수락했습니다", "Challenge declined / 대결을 거절했습니다") so the app says the same thing everywhere.
4. **`onChanged` has no real refetch yet.** `HomeDashboard.tsx` renders `<UpNextCard data={summary?.upcoming} loading={fixturesLoading} />`; the summary comes from fixtures until D6KELE-24 (`useDashboardSummary`) lands. This ticket wires `onChanged` in `HomeDashboard` only if `refetch` exists by then (see Risks).
5. **No frontend test runner** (development.md → "Writing tests"). Logic that can be pure goes in `upNext.ts` (already the pattern) so it's testable once Vitest is added.
6. `sonner` is already used (`import { toast } from 'sonner'`), and `Toaster` is mounted in `App.tsx`.

## Decisions

| # | Question | Options | Recommendation |
|---|---|---|---|
| D1 | Where does "Play now → /games" appear after a challenge is accepted? | (a) A sonner toast with an action button: "Challenge accepted" · **Play now** → `navigate('/games')`. (b) Keep the row on screen in an "accepted" state with a Play now link until the next refetch. | **(a)**: the ticket says success = toast + `onChanged()` and the row leaves the pending list on refetch, so (b) would need extra per-row state that fights the refetch. A toast action needs no state. Toast duration for this one is longer (~8 s) so it can be reached |
| D2 | How to prevent double requests? | (a) Disable the row's buttons via `useState` only. (b) `useState` for the disabled look **plus** a `useRef<Set<string>>` of in-flight `type-id` keys checked synchronously at the top of the handler. | **(b)**: two clicks in the same tick both see the stale `useState` value; the ref check closes that gap (AC: "Double-clicking can't send two requests"). The set is cleared in `finally`. Both buttons of a row disable together; other rows stay usable |
| D3 | How is failure detected across the three styles? | (a) Normalize in the card: a local `runPendingAction(item, 'accept' \| 'decline', userId)` that returns `boolean` (friend: try/catch; challenge: the boolean; team accept: `!== null`; team decline: the boolean). (b) Change the API modules to one style. | **(a)**: keeps the diff focused; other callers (`MyPartners`, `Games`, `Teams`) rely on current behavior. Put the dispatch in a new `useUpNextActions.ts` hook so the card stays presentational |
| D4 | What does the button label/aria-label say at 360 px? | Visible: "Accept / 수락" and "Decline / 거절" (same words as `Games.tsx`). `aria-label` includes the person: "Accept request from {name}". Layout: on narrow widths the actions wrap under the sentence (`flex-wrap`, link `basis-48`, actions `ml-auto`) so two `size="sm"` buttons plus a long Korean sentence never overflow. | As written. `DashboardEmptyState`/theme tokens only; `Button` `size="sm"`, `variant="outline"` for Decline, default for Accept |
| D5 | What happens to a row whose request was already handled elsewhere (stale dashboard; backend returns 404/409)? | (a) Treat as failure: error toast, row stays (the ticket's rule). (b) Special-case "already handled" and refetch. | **(a)** per the ticket. Calling `onChanged()` on failure too would silently fix stale rows but contradicts "the row stays"; I'll mention it in the report instead of deciding it |

Small implementation details (my call, for the report): `navigate` from `react-router` (`useNavigate`); toast ids per row (`${type}-${id}`) so a retry replaces its own error toast instead of stacking; no new icons.

## Files

| File | Change |
|---|---|
| `GG/Frontend/src/app/components/dashboard/upNext.ts` | **Edit.** Add pure helpers: `pendingItemKey(item)` → `'friendRequest-12'`, and `pendingActionLabels` is not needed (strings stay in the component for `t()`). Nothing else changes |
| `GG/Frontend/src/app/components/dashboard/useUpNextActions.ts` | **New.** `useUpNextActions(onChanged?)` → `{ act(item, 'accept' \| 'decline'), isBusy(item) }`. Reads `userId` from `useAuth()`; ref-set guard (D2); dispatches to the six API functions (D3); success toast (+ "Play now" action for an accepted challenge, D1) then `onChanged?.()`; failure toast, row stays. If `userId` is null, does nothing |
| `GG/Frontend/src/app/components/dashboard/UpNextCard.tsx` | **Edit.** Destructure `onChanged`, call the hook, fill the `item-actions` slot with the two buttons (`disabled={isBusy(item)}`, `aria-busy`), apply the narrow-width wrap from D4. Remove the "unused until D6KELE-51" comment |
| `GG/Frontend/src/app/components/dashboard/HomeDashboard.tsx` | **Edit, conditional.** Pass `onChanged={refetch}` once D6KELE-24 provides it. Until then pass nothing (the call is optional chained) |
| `docs/features/home-dashboard.md` | **No change expected.** The contract already names these calls. If review changes anything (e.g. D5), update it in this PR and tell the D6KELE-14 / -24 owners |

No backend, schema, route, migration or API-module changes. No new dependencies.

## Strings (Korean are drafts until Dr. Kim reviews, ui-spec.md)

| English | 한국어 |
|---|---|
| Accept | 수락 |
| Decline | 거절 |
| Accept request from {name} / Decline request from {name} (aria-label) | {name}님의 요청 수락 / {name}님의 요청 거절 |
| Request accepted / declined | 요청을 수락했습니다 / 요청을 거절했습니다 (existing) |
| Challenge accepted / declined | 대결을 수락했습니다 / 대결을 거절했습니다 (existing) |
| Team invite accepted / declined | 팀 초대를 수락했습니다 / 팀 초대를 거절했습니다 (new) |
| Play now | 지금 플레이 (new) |
| Could not accept / decline. Please try again. | 수락하지 못했습니다. 다시 시도해 주세요. / 거절하지 못했습니다. 다시 시도해 주세요. (new) |

## Steps (each leaves the app runnable)

1. `upNext.ts` `pendingItemKey` + `useUpNextActions.ts` (no UI yet). Check: `npm run lint`, `npm run typecheck`.
2. Fill the slot in `UpNextCard.tsx` with buttons, wired to the hook. Check at 360 px, English and Korean.
3. Wire `onChanged` in `HomeDashboard.tsx` if `refetch` exists. Otherwise leave and note it.
4. Verification and report.

## Tests and verification

- No unit tests (no frontend runner). The helper is pure so it can be tested later; the hook's guard and the success/failure matrix are in the browser checklist below.
- `cd GG/Frontend && npm run lint` (must pass) and `npm run verify`.
- Browser against a **local** backend with seeded rows (one friend request, one challenge, one team invite addressed to the logged-in user), in English and Korean at 360 px with no horizontal scroll:
  - Accept a friend request → toast, row gone after refetch, person appears in `/partners`. Decline → toast, row gone.
  - Same for a challenge (accept shows the toast with **Play now** → `/games`) and a team invite.
  - Double-click Accept quickly → exactly one request in the Network tab; both buttons disabled while running.
  - Stop the backend (or return the request already handled) → error toast, row stays, buttons re-enable.
  - Row with a long Korean sentence and long first name: no horizontal scroll.
- Real `pending.items` only after D6KELE-23 + D6KELE-24 merge; until then the card uses the fixture.

## Risks

- **Fixture ids hit real endpoints in dev.** While `HomeDashboard` renders `dashboardFixture` (DEV only), clicking Accept sends the fixture's `id` to the real backend, which could act on a real row with that id in a local DB. Production doesn't use fixtures. I'll note it in the PR and test with seeded rows whose ids I set deliberately; adding a prop to disable actions in fixture mode would change the contract's component props, so I'm not doing that without team say-so.
- **Release gating.** Until D6KELE-52 lands, a logged-in user could craft `body.userId` for someone else; the UI is unaffected, but the PR must say "do not release before D6KELE-52".
- **Merge order.** Edits `UpNextCard.tsx` (task 013 is merged) and possibly `HomeDashboard.tsx` (D6KELE-24 also edits it). The `onChanged` wiring is a one-line change to minimize conflicts.
- **Refetch timing.** `onChanged()` is called after the API resolves; the toast shows immediately. If the refetch is slow the accepted row stays visible with disabled buttons until the data returns. I'll keep the row disabled (not hidden) so it can't be double-sent.
- **Korean strings** are drafts.

## Changes from review (2026-10-30)

- **A handled row leaves at once (AC1, AC2).** The in-flight guard was cleared in `finally` even after a success, so the row stayed with its buttons enabled until a refetch (and `HomeDashboard` has none until D6KELE-24): a second click sent the same accept again. `useUpNextActions` now remembers the rows whose request succeeded (`isHandled`) and `UpNextCard` hides them. This replaces the Risks note above ("keep the row disabled (not hidden)"). The counts above the rows still update on the parent's refetch.
- **`aria-busy`** is set on both buttons while their request runs, as planned in the files table.
- **Success toasts** use a `switch` per type instead of a lookup table with an unused entry.
- **Release gate (AC3) is met:** D6KELE-52 is Done and all six accept/decline/reject routes have `self('body.userId')` on `main`.
