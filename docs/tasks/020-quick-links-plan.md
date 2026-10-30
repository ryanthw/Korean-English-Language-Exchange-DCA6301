# Task 020 plan — Dashboard quick links (frontend)

Status: **agent-proposed; approved by the ticket owner, Daniel Lim, 2026-10-30 (D1–D4 as recommended: option (a), D3 as listed).**

Task: [020-quick-links.md](020-quick-links.md) · Jira D6KELE-17

## What the code does today (findings)

1. **The slot exists.** `HomeDashboard.tsx:163-164` renders `<WidgetPlaceholder title={t('Quick links', '바로 가기')} className={FULL_ROW} />` under `{/* QuickLinks (D6KELE-17): no props */}`. Every other merged widget sits in a `grid min-w-0 grid-cols-[minmax(0,1fr)]` wrapper (PR #11 review), so this one will too.
2. **All six contract routes exist** in `routes.tsx`: `discover`, `partners`, `schedule`, `games`, `postcards`, `view-profile`. `/tutor` doesn't (Sprint 2), so it stays out.
3. **v5 wording to reuse** (the deleted `DashboardHome.tsx`, last at `d57a29c`): "Your profile / 내 프로필" (`UserRound`), "Discover partners / 파트너 찾기" (`Search`), "My friends / 내 친구" (`Users`), "Calls & meetings / 통화 · 미팅" (`PhoneCall`), "Games / 게임" (`Gamepad2`). Each card also had a one-line subtitle. v5 had **no Postcards card**; the existing string "Postcards / 엽서" is used in `PostcardHub.tsx`.
4. **Naming mismatch:** the contract calls the link "Partners", but the v5 card and the bottom nav (`AppShell.tsx:232`) say "My friends" / "Friends" (친구) for `/partners`.
5. **Link styling pattern:** dashboard widgets render links as `<Button asChild><Link to=…/></Button>` (`DashboardEmptyState`, `ProfileSummaryCard`, `MilestonesCard`), which gives the shared focus ring (`focus-visible:ring-ring/50 ring-[3px]`) from `components/ui/button.tsx`.
6. **Card pattern:** widgets use `<Card className="gap-4">` + `<CardHeader className="pt-5"><CardTitle className="font-semibold">`.
7. No frontend test runner yet (development.md). The link list goes in a plain `.ts` module like the other widgets' helpers (`streak.ts`, `socialStats.ts`).

## Decisions

| # | Question | Options | Recommendation |
|---|---|---|---|
| D1 | Labels (client-visible copy) | (a) v5 titles + "Postcards / 엽서": Discover partners / 파트너 찾기, My friends / 내 친구, Calls & meetings / 통화 · 미팅, Games / 게임, Postcards / 엽서, Your profile / 내 프로필. (b) The contract's short names: Discover, Partners, Schedule, Games, Postcards, Profile (new KO copy) | **(a)**: the ticket says to reuse the v5 wording, and "My friends" / "Calls & meetings" match the bottom nav users already know. No new Korean copy except an existing string |
| D2 | v5 subtitles ("Swipe and match", …) | (a) Titles only. (b) Keep subtitles | **(a)**: the ticket asks for a compact grid; at 360 px two columns of ~150 px can't fit "Customize your profile, languages, interests, bio, and photo" without long wraps |
| D3 | Columns | 2 at < 640 px, 3 at `sm`, 6 at `lg` (one row in the full-width slot) | As listed: 6 links divide evenly into 2 × 3 and 3 × 2, and fit one row on desktop |
| D4 | Tile element | (a) `Button asChild variant="outline"` around a `Link`, stacked icon over label (`h-auto flex-col whitespace-normal`). (b) A custom styled `Link` | **(a)**: reuses `components/ui/button` and its focus ring, like the other widgets' links |

Small details (my call, listed for the report): order = the contract's order (Discover, Partners, Schedule, Games, Postcards, Profile); icons = the v5 ones plus `Mail` for Postcards; the list is a `<nav aria-label="Quick links">` with a `<ul>`; labels wrap inside the tile (`break-keep` for Korean) instead of overflowing.

## Files

| File | Change |
|---|---|
| `GG/Frontend/src/app/components/dashboard/quickLinkItems.ts` | **New.** (Not `quickLinks.ts`: it would differ from `QuickLinks.tsx` only in case, which breaks on Windows/macOS.) `QUICK_LINKS`: `{ to, icon, label: [en, ko] }[]` in contract order. Plain data, testable later |
| `GG/Frontend/src/app/components/dashboard/QuickLinks.tsx` | **New.** No props. Card "Quick links / 바로 가기", grid of `Button asChild variant="outline"` + `Link` tiles |
| `GG/Frontend/src/app/components/dashboard/HomeDashboard.tsx` | Replace the placeholder with `<QuickLinks />` in the usual `grid min-w-0` wrapper (`FULL_ROW`) |
| `docs/tasks/020-*` | **New** |

No backend, API, contract or route changes. `QuickLinks` takes no data, so it has no loading or empty state.

## Steps

1. `quickLinkItems.ts` + `QuickLinks.tsx`, wire into `HomeDashboard.tsx`. Check: lint, typecheck.
2. Browser: both servers, log in, `/home`. Click each tile → lands on its page (AC1). Tab through: each tile gets a visible focus ring, Enter opens it. EN and KO at 360 / 768 / 1280 px: 2 / 3 / 6 columns, no horizontal scroll, labels wrap inside tiles.
3. Verification, PR.

## Tests and verification

- No unit tests: no frontend test runner (development.md). Future test for `quickLinkItems.ts`: every `to` is a route in `routes.tsx`, and there are 6 entries in contract order.
- AC1 checked two ways: the six paths compared against `routes.tsx` (finding 2), and clicking each tile in the browser.
- `cd GG/Frontend && npm run lint` (must pass) and `npm run verify` (no new type errors against the known baseline).

## Risks

- **Copy:** D1 (a) means the labels differ from the contract's names. If the team prefers the contract's, it's a one-file change in `quickLinkItems.ts` plus new Korean copy for Dr. Kim.
- **AI Tutor:** when `/tutor` ships (Sprint 2), adding it makes 7 links; the `lg` grid would need 7 columns or a second row. Out of scope here.
