# Task 020 — Dashboard quick links (frontend)

| | |
|---|---|
| Source | Jira **D6KELE-17** "Add dashboard quick actions - Frontend" (Epic D6KELE-4, Sprint 1). Iteration Plan Feature 3 US1 AC1. Description written for D6KELE-43 (2026-10-23) |
| Specs | [features/home-dashboard.md](../features/home-dashboard.md) → "Integration contract (Sprint 1)" (Frontend structure: `QuickLinks.tsx`, no props; "Quick links (D6KELE-17)"; team decision 2026-10-23: quick actions = static quick links only), [design/ui-spec.md](../design/ui-spec.md) (components, tokens, 360 px, keyboard and focus rings) |
| Owner / reviewers | Owner: Daniel Lim. Reviewer: Ryan Walker |
| Branch | `task/020-quick-links` |
| Plan | [020-quick-links-plan.md](020-quick-links-plan.md) |
| Depends on | D6KELE-10 (task 006, merged): the `QuickLinks` slot in `HomeDashboard.tsx` |

## Why

IP US1 AC1: the dashboard keeps links to the main sections. Task 006 replaced the v5 link cards on `/home` with the dashboard and left a "Quick links" placeholder slot. This task fills it.

## Scope

**In scope**

1. `components/dashboard/QuickLinks.tsx`, no props: a "Quick links" / "바로 가기" card with the contract's links, in order: Discover `/discover`, Partners `/partners`, Schedule `/schedule`, Games `/games`, Postcards `/postcards`, Profile `/view-profile`. `lucide-react` icons, bilingual labels reusing the v5 `DashboardHome.tsx` wording.
2. Compact grid: 2 columns at 360 px, more on wider screens. Every link keyboard reachable with a visible focus ring.
3. Replace the placeholder in `HomeDashboard.tsx` with `QuickLinks`.

**Out of scope**

- Recommendations (D6KELE-48, done), the AI Tutor link (`/tutor`, added with the tutor UI in Sprint 2), personalized actions.

## Acceptance criteria (from the ticket)

1. Every link opens the right page. No link points to a route that doesn't exist.
2. `cd GG/Frontend && npm run lint && npm run verify` pass. Checked in the browser in English and Korean at 360 px wide with no horizontal scroll. All strings use `t('English', '한국어')`. Uses `components/ui/*` and theme tokens only.
