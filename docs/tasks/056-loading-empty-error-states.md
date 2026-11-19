# Task 056: Consistent loading, empty and error states on the v5 pages (D6KELE-92)

**Jira:** [D6KELE-92](https://dca-6301.atlassian.net/browse/D6KELE-92) (Task, 2 pts) · **Epic:** [D6KELE-85](https://dca-6301.atlassian.net/browse/D6KELE-85) UI Design · **Sprint:** 3 · **Owner:** unassigned

## Goal

Every page that loads data looks and behaves the same while loading, when there is nothing to show, and when a request fails.

## Context

`docs/design/ui-spec.md`: "Loading, empty and error states on every data-driven widget." The dashboard and tutor already follow this (`Skeleton`, `DashboardErrorBanner`, empty-state copy). The v5 pages each do it differently: a blue `Loader2` spinner (Schedule), nothing at all, or a raw error string.

## Scope

- Audit every data-driven v5 page and list each one's current loading, empty and error behavior in the plan: Discover, MyPartners, Chat, Schedule, PostcardHub, Games/GamesProfile, Profile/ViewProfile, AIAssistant, Translator.
- Add small shared components if the dashboard ones aren't generic enough, e.g. `ui/empty-state.tsx` (icon + title + body + optional action) and `ui/error-banner.tsx` (message + Retry). Reuse `ui/skeleton`.
- **Loading:** skeletons shaped like the content (spinners only for actions that take under ~1 s).
- **Empty:** a friendly bilingual message with a next step (e.g. MyPartners empty → "Find a partner" button to Discover).
- **Error:** a friendly bilingual message with Retry. Never show raw error text or a stack trace. AI 429/503 errors use the existing friendly message.
- Toasts (`sonner`): use them the same way for action results (saved / failed).

**Out of scope:** backend error formats. New empty-state illustrations (icons only).

## Acceptance criteria

1. Every listed page has a skeleton (or a justified spinner), an empty state and an error state with Retry.
2. All new copy uses `t('English', '한국어')`, and the Korean is listed in the PR for Dr. Kim's review.
3. Tested by throttling or blocking the API in DevTools for each page.
4. `cd GG/Frontend && npm run lint && npm run verify` pass. Checked in the browser in English and Korean at 360 px wide with no horizontal scroll.

## Refs

`components/dashboard/DashboardErrorBanner.tsx` · `components/ui/skeleton.tsx` · `components/ui/sonner.tsx`
