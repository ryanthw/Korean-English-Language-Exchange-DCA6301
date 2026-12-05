# Task 080: Unknown URLs show React Router's developer "404 Not Found / Hey developer" screen (D6KELE-83)

**Jira:** [D6KELE-83](https://dca-6301.atlassian.net/browse/D6KELE-83) (Bug, Low, Frontend) · **Owner:** Daniel Lim · **Reporter:** Ryan Walker · **Labels:** frontend, ux

This file copies the Jira ticket so the repo has the scope. Jira is the source if they ever disagree.

## What happens

Opening a URL the app doesn't define shows React Router's built-in developer error screen ("Unexpected Application Error! / 404 Not Found / Hey developer 👋 …"): plain unstyled English text, no navigation, no Korean, and a message aimed at developers. Found in production on 2026-11-15 during the Sprint 2 deploy smoke test (D6KELE-68). The deploy didn't cause it.

**Steps:** sign in, then go to `/friends` (the real Friends page is `/partners`), or any unknown path such as `/tutors` or an old bookmark.

**Expected:** a friendly, bilingual "page not found" page inside the normal app layout, with a way back ("Go to Home" / 홈으로 가기).

## Cause

`GG/Frontend/src/app/routes.tsx` (`createBrowserRouter`) has no catch-all route (`path: '*'`) and no `errorElement` / `ErrorBoundary` on any route, and the app has no NotFound or error component. Without an `errorElement`, the same developer screen also replaces the whole app when any route component **throws during render**.

## Suggested fix

- A `NotFound` page (bilingual `t()`, `components/ui/*`, a link to `/home`) as a `{ path: '*' }` route.
  - Inside the authenticated `Layout` children, so signed-in users keep the header and nav.
  - Signed-out users hitting an unknown path go to `/login`, or see a bare not-found page.
- An `errorElement` on the root route: a friendly "Something went wrong" page with Reload and Home actions. Details go to the console only.
- No backend change. The Express SPA fallback already serves `index.html` for unknown HTML paths.

## Acceptance criteria

- [ ] An unknown path while signed in shows a not-found page with the app header and nav, in EN and KO, at 360 px and desktop.
- [ ] An unknown path while signed out doesn't show the developer screen.
- [ ] A render error in a route shows the friendly error page, not React Router's default.
- [ ] `npm run lint` and `npm run verify` pass in `GG/Frontend`.
