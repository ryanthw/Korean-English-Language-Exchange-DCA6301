# Plan: Task 080, friendly not-found and error pages (D6KELE-83)

Status: **agent-proposed. The ticket owner, Daniel Lim, approved the plan and D1–D4 (all as recommended) on 2026-12-02. Implemented. The manual browser check is still pending (see Results).**

Task: [080-not-found-page.md](080-not-found-page.md) · Jira: [D6KELE-83](https://dca-6301.atlassian.net/browse/D6KELE-83)

## Findings (`main` at `ee1f494`)

- `routes.tsx` has one root route (`RootLayout`) with public children (`login`, `register`, `terms`, `privacy`, dev-only `dev/colors`) and a pathless `RequireAuthLayout` → `Layout` (the app shell with header and nav) holding every signed-in page. There's no `path: '*'` and no `errorElement` anywhere, which confirms the ticket.
- `RequireAuthLayout` already redirects a signed-out user to `/login` (or `/login?expired=1`), and it shows a spinner while `GET /api/auth/me` is loading. So a catch-all **inside** that layout covers both cases:
  - signed in → not-found page with header and nav
  - signed out → `/login` (AC2)
- `react-router` is 7.13.0, which has `errorElement`, `useRouteError` and `isRouteErrorResponse`.
- An `errorElement` replaces the route it's on, rendered in the parent's `<Outlet>`. One on a **pathless route wrapping the `Layout` children** therefore keeps the header and nav when a page throws. One on the **root** route is the last resort, for errors in `RootLayout`, `Layout` itself or the public pages.
- **A real production case this also fixes:** `dev/colors` is the only lazy route today, but any future `lazy()` chunk can fail to load after a deploy ("Failed to fetch dynamically imported module"). That shows the same developer screen. A Reload button fixes it for the user.
- The language and auth providers wrap `RouterProvider` (`App.tsx`), so `t()` works in error elements.
- Vitest is on `main` (task 075), so pure logic here can be unit-tested.
- The server returns **200** with `index.html` for unknown paths (SPA fallback). That doesn't change here: a client-rendered app can't send a real 404 status without server routing knowledge, and the ticket says no backend change.

## Decisions (ticket owner, 2026-12-02: all as recommended)

| # | Question | Options | Recommendation |
|---|---|---|---|
| D1 | Signed-out user on an unknown path | (a) One `{ path: '*' }` **inside** the signed-in `Layout`. `RequireAuthLayout` sends signed-out users to `/login` (after login they land on `/home`). (b) Also a public bare not-found page for signed-out users. That needs a second catch-all that picks the layout from auth state | **(a)**. It meets AC2 with one route and no ranking ambiguity between two `*` routes. A mistyped public URL (e.g. `/term`) goes to login, which is acceptable for this app |
| D2 | Where the error boundary sits | (a) **Two:** a pathless route with `errorElement` wrapping the signed-in pages, so a crash keeps header and nav, **plus** a root `errorElement` as the last resort (full-page). (b) Root only, as the ticket's minimum | **(a)**. A crash in one page shouldn't take the nav with it, and the root one still catches everything else |
| D3 | Error page behavior | **Reload** (`window.location.reload()`) and **Go to Home** (`/home`). No error text on screen. `console.error` logs the details once. A route error response with status 404 shows the not-found page instead | As described |
| D4 | **Copy** (user-visible) | Not found: **"Page not found" / "페이지를 찾을 수 없어요"**, body **"The page you're looking for doesn't exist or has moved." / "찾으시는 페이지가 없거나 이동되었어요."**, button **"Go to Home" / "홈으로 가기"**. Error: **"Something went wrong" / "문제가 발생했어요"** (the existing KO phrase from Login/Register), body **"Please reload the page. If it keeps happening, go back to Home." / "페이지를 새로고침해 주세요. 계속 문제가 생기면 홈으로 돌아가세요."**, buttons **"Reload" / "새로고침"** and **"Go to Home" / "홈으로 가기"** | As listed. Dr. Kim reviews the Korean before release (ui-spec rule) |

## Design

- **New `components/errors/NotFound.tsx`:** a centered card in the content area. It has a lucide icon, title, body and a "Go to Home" `Button` (`components/ui/button`, as a `Link` to `/home`), uses theme tokens (`bg-background`, `text-muted-foreground`, …) so dark mode works, and every string is `t()`.
- **New `components/errors/RouteError.tsx`:** the `errorElement`.
  - It reads `useRouteError()` and logs it once (`useEffect` → `console.error`).
  - If the error is a 404 route response it renders `<NotFound />`. Otherwise it renders the "Something went wrong" card with Reload and Home.
  - It has a `fullPage` prop: the root instance fills the screen, and the in-layout instance fits the content area.
- **New `components/errors/routeErrorKind.ts`:** a pure `routeErrorKind(error)` → `'not-found' | 'error'` (a 404 `ErrorResponse` → `'not-found'`, everything else → `'error'`), with a Vitest test.
- **`routes.tsx`:**
  - The root route gets `errorElement: <RouteError fullPage />`.
  - Inside `Layout`, the existing children move under `{ errorElement: <RouteError />, children: [...] }`, and `{ path: '*', Component: NotFound }` goes last.
  - No path changes for existing pages.
- **Docs:** add `*` (not found) and the error boundaries to `docs/design/ui-spec.md` → routes.

## Files to change

| File | Change |
|---|---|
| `GG/Frontend/src/app/components/errors/NotFound.tsx` | New |
| `GG/Frontend/src/app/components/errors/RouteError.tsx` | New |
| `GG/Frontend/src/app/components/errors/routeErrorKind.ts` + `routeErrorKind.test.ts` | New: pure helper and its Vitest test |
| `GG/Frontend/src/app/routes.tsx` | Root `errorElement`, pathless error-boundary wrapper, `*` route |
| `docs/design/ui-spec.md` | Route table rows |

No backend, API or schema changes.

## Tests

- `routeErrorKind.test.ts` (Vitest): a 404 `ErrorResponse` → `not-found`. Other statuses (401, 500), a thrown `Error`, a string, `null` and `undefined` → `error`.
- Component and DOM tests are out of scope (no jsdom, task 075). Behavior is checked manually.

## Verification

- `cd GG/Frontend && npm run lint`, `npm test`, `npm run verify` (no new type errors compared with `main`).
- **Manual**, at 360 px and desktop, EN and KO, light and dark:
  - Signed in: `/friends` and `/tutors` → the not-found page inside the shell (header and nav visible), and "Go to Home" → `/home`.
  - Signed out: `/friends` → `/login`, with no developer screen.
  - **Render error:** a temporary local `throw` in one page (**not committed**) → the error card inside the shell, Reload works, and the console shows the error once. A `throw` in `Layout` → the full-page error card.
  - A deep unknown path (`/tutor/1/abc/def`) → not found.
- **Signed-in checks need the backend and a DB.** If I can't run them, I'll say so and leave them as a checklist in the PR, as in tasks 073–076. The signed-out redirect and the error page itself can be checked with only the frontend dev server running.

## Risks

- Moving the signed-in pages under a pathless wrapper changes only the route tree, not any path. Every existing page still renders, which I'll check by clicking through the nav.
- Unknown paths still return HTTP 200 from the server (SPA fallback). Search engines don't matter for this app.

## Results (2026-12-02)

What changed:
- **New `components/errors/`:**
  - `NotFound.tsx`: `NotFound`, plus a shared `StatusCard` and `HomeButton`.
  - `RouteError.tsx`: the `errorElement`, which logs once and shows the not-found page for a 404 response.
  - `routeErrorKind.ts` and its test.
  - Everything uses theme tokens and `components/ui/button`, and every string is `t()`. The copy is as in D4.
- **`routes.tsx`:**
  - The root `errorElement` is `<RouteError fullPage />`.
  - The signed-in pages moved under a pathless `{ errorElement: <RouteError /> }`, and `{ path: '*', Component: NotFound }` comes last.
  - No path changed.
- **`docs/design/ui-spec.md`:** route rows for `*` and the error boundary.
- **Deviation:** the helper is `routeErrorKind.ts`, not `routeError.ts`. On Windows (case-insensitive file names) `routeError.ts` collided with `RouteError.tsx`, so `./RouteError` resolved to the helper and the build failed.

Verification:
- `npm run lint`: passes, 0 errors and 0 warnings.
- `npm test`: 8 files, 147 tests pass, including `routeErrorKind.test.ts`:
  - a 404 route response → `not-found`
  - 401/403/500/503 responses, thrown errors (including a chunk-load `TypeError`), a string, `null`, `undefined`, and `{ status: 404 }` (not a route response) → `error`
- `npm run verify`: the build succeeds and the tests pass. `tsc`: 63 errors, an identical list to `main`.
- **Not done yet:** the manual checks above (signed in and out, EN/KO, 360 px and desktop, light and dark, a temporary `throw`). There was no browser automation in the agent's session, and the signed-in checks need the backend and a DB. They're listed as a checklist in the PR.

### Manual checks (PR review, 2026-12-05)

Run on `main` + this branch, scratch backend and DB, Chrome, dark theme. 360 px checked in a 360 px iframe.
- [x] Signed out: `/friends` → `/login`, no developer screen (AC2).
- [x] Signed in, EN, desktop: `/friends` shows "Page not found" inside the shell, with header and nav (AC1).
- [x] Signed in, KO, 360 px: `/tutors` shows "페이지를 찾을 수 없어요" with 홈으로 가기 inside the shell, no overflow (AC1).
- [x] A temporary `throw` in `TutorVocabulary` (not committed) shows "문제가 발생했어요" with 새로고침 / 홈으로 가기 inside the shell; the nav stays (AC3).
- Not checked: light theme (the cards use theme tokens only) and the full-page root error card.

