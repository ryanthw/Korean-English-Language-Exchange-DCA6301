# Plan: Task 074, Terms of Service and Privacy Policy links on signup (D6KELE-82)

Status: **agent-proposed. The ticket owner, Daniel Lim, approved the plan and D1–D4 (all as recommended) on 2026-11-27. Implemented. Still needs Dr. Kim's approval of the text and a manual browser check (see Results).**

Task: [074-signup-legal-links.md](074-signup-legal-links.md) · Jira: [D6KELE-82](https://dca-6301.atlassian.net/browse/D6KELE-82)

## Findings

- `Register.tsx:204` and `:208`: both links are `<a href="#">` inside the `<label htmlFor="terms">`. Because they sit inside the label, clicking a link today **also toggles the checkbox**, so the user can tick "agree" without meaning to.
- The required-checkbox check is client-side only (`Register.tsx:33`). Nothing records consent on the server. That's fine for this bug, and I'm not proposing a schema change.
- There is no Terms or Privacy text anywhere in the repo or `docs/`. The facts a privacy page would need are already written down in `docs/security.md`, so a draft wouldn't need to invent anything:
  - **Data we store:** account (name, email, hashed password), profile fields (native/target language, level, age, gender, profession, MBTI, zodiac, time zone, bio, interests), uploaded avatar, chats, postcards, meetings and availability, game results, tutor sessions and vocabulary.
  - **Who can see it:** public vs private profile fields, `Hide` visibility, chats are participants-only.
  - **Third parties:** Google Gemini (AI Tutor text, AI Assistant audio, translation), Agora (video and voice calls). Tutor speech-to-text and text-to-speech run in the browser.
  - **Retention and deletion:** history the user can delete, `saveHistory = false` sessions are deleted when they end, and account deletion in Edit Profile.
  - **Hosting:** Georgia Tech Plesk.
  - **Contact:** the team address in `security.md` (`langmatch.dca6301@gmail.com`), unless the team picks another (D4).
- `/login` and `/register` are public routes in `routes.tsx` (outside `RequireAuthLayout`), so new public pages fit next to them.
- Related (F9): `Login.tsx:135` "Forgot password?" is `href="#"`, and the "Remember me" checkbox isn't wired to anything. No password-reset flow exists in the backend, and building one needs an email sender, which falls under the "free to operate" constraint. That's a separate feature.
- The team rule in `docs/design/ui-spec.md` is that Dr. Kim reviews all Korean UI text before release. Policy text is client-visible, so the client should approve it.

## Decisions (ticket owner, 2026-11-27: all as recommended)

| # | Question | Options | Recommendation |
|---|---|---|---|
| D1 | How to fix the links | (a) Add short, plain-language **Terms** and **Privacy** pages (EN + KO) built only from the facts above, marked as a class-project notice, and link them. (b) Remove the links and keep plain text until real documents exist. (c) Link Georgia Tech's privacy page if Dr. Kim agrees | **(a)**, with the text **approved by Dr. Kim before merge**. If approval won't arrive before the final demo, ship **(b)** as a stopgap (a 5-line change) and keep (a) on this branch |
| D2 | How the documents open | (a) Public routes `/terms` and `/privacy`, opened in a **new tab** from signup so the half-filled form isn't lost. (b) A modal (`components/ui/dialog`) on the signup page. (c) Same-tab navigation (loses the form) | **(a)**. The pages can be linked from anywhere (Login, a future footer, the Jira ticket) and the form state survives |
| D3 | Login "Forgot password?" and "Remember me" (F9) | (a) Out of scope here; open a separate Bug ticket. (b) In this ticket, remove both dead controls (no reset flow exists). (c) In this ticket, keep "Forgot password?" but change it to text like "Contact us to reset your password" | **(a)**. It keeps this PR focused on the ticket's expected result. If the team wants the demo screens clean now, (b) is a small, separate commit |
| D4 | Contact address and "last updated" date on the pages | The team Gmail from `security.md`, a Georgia Tech address of Dr. Kim's choosing, or no contact line | **Team Gmail**, with the date set to the merge date. Dr. Kim can swap it during review |

## Design (if D1 = a, D2 = a)

- New `GG/Frontend/src/app/components/legal/LegalPage.tsx`: a shared layout with title, "last updated" line and sections, using the theme tokens and `components/ui/*` (no new libraries). It includes a "Back" link to `/register` and to `/login`.
- New `Terms.tsx` and `Privacy.tsx`: each section is a `t('English', '한국어')` pair.
  - **Privacy sections:** what we collect · why · who can see it · third-party services (Gemini, Agora) · browser-only voice for the tutor · how long we keep it and how to delete it · contact.
  - **Terms sections:** what LangMatch is (a Georgia Tech class project for language exchange) · eligibility and account responsibility · acceptable use (respectful conduct, no harassment or spam, no sharing others' personal information) · AI features can be wrong · the service may change or end, with no warranty · contact.
  - Every claim maps to a fact in `security.md` or the code. I won't add claims we can't back (no "we never share data", no GDPR or PIPA compliance claims). The Korean text is a developer draft for Dr. Kim to review.
- `routes.tsx`: add `{ path: 'terms' }` and `{ path: 'privacy' }` next to `login` / `register`, as public routes.
- `Register.tsx`: change the links to `<Link to="/terms" target="_blank" rel="noopener noreferrer">` (and the same for `/privacy`). Move them **outside** the `<label>`, or call `stopPropagation`, so clicking a link no longer ticks the checkbox. The checkbox stays required.
- Docs: `docs/design/ui-spec.md` route table gets `/terms` and `/privacy`. `docs/security.md` gets a one-line pointer saying the privacy page must change whenever data handling changes.

If D1 = b: drop the two `<a>` tags and leave the plain text. If D1 = c: same as (a)'s `Register.tsx` change, but the link points to the external URL Dr. Kim gives.

## Files to change (D1 = a, D2 = a, D3 = a)

| File | Change |
|---|---|
| `GG/Frontend/src/app/components/legal/LegalPage.tsx` | New: shared layout |
| `GG/Frontend/src/app/components/legal/Terms.tsx` | New |
| `GG/Frontend/src/app/components/legal/Privacy.tsx` | New |
| `GG/Frontend/src/app/routes.tsx` | Two public routes |
| `GG/Frontend/src/app/components/Register.tsx` | Real links in a new tab, moved outside the label |
| `docs/design/ui-spec.md`, `docs/security.md` | Route rows and a "keep the privacy page in sync" note |

No backend, API or schema changes.

## Implementation steps (after approval)

1. Add the pages, layout and routes. Reaching `/terms` and `/privacy` directly works, and nothing links to them yet.
2. Wire up the links in `Register.tsx` and fix the label/checkbox click.
3. Update the docs. Post the EN/KO text on the Jira ticket (or send it to Dr. Kim) for approval.

## Verification

- `cd GG/Frontend && npm run lint` (must pass) and `npm run verify` (no new type errors compared with `main`).
- Manual, with the frontend dev server only (the pages are static, so no DB is needed), at 360 px and desktop width, in English and Korean:
  - On `/register`: each link opens the right page in a new tab, the form keeps its values, and clicking a link **doesn't** tick the checkbox.
  - The checkbox is still required: submitting unticked shows the existing error.
  - `/terms` and `/privacy` load when signed out and when signed in, without sideways scroll at 360 px, and the back links work.
  - Keyboard: Tab reaches both links and the checkbox in order, and Enter opens a link (QA step A15).
- There's no frontend test runner, so no unit tests (same as task 073).

## Risks

- **Legal text:** the team isn't lawyers. The pages are a plain-language notice for a class project, and the client must approve them. The draft must stay limited to verifiable facts.
- **Drift:** if data handling changes (new third party, new field), the privacy page goes stale. The `security.md` pointer mitigates this.
- **Merge overlap:** PR #56 (task 047, signup QA) also touches `Register.tsx`. I'll rebase onto whichever merges first.

## Results (2026-11-27)

What changed:
- New public pages `/terms` and `/privacy` (`components/legal/Terms.tsx`, `Privacy.tsx`), built on a shared `LegalPage.tsx` that holds the contact email (D4) and `LEGAL_LAST_UPDATED`. They use theme tokens and have no new dependencies. Every string is `t('English', '한국어')`.
- `Register.tsx`: both links are `<Link target="_blank" rel="noopener noreferrer">` (D2). They now sit outside the `<label>`, so clicking a link no longer ticks the checkbox. The checkbox gets a full `aria-label` and is still required.
- `routes.tsx`: two public routes next to `login` / `register`.
- Docs: `design/ui-spec.md` route rows. `security.md` says to keep `/privacy` in sync with data handling.
- D3: the login items were split out to **[D6KELE-110](https://dca-6301.atlassian.net/browse/D6KELE-110)** (Bug, linked to D6KELE-82 and D6KELE-34).

Fact check of the privacy text against the code:
- Passwords hashed (bcrypt in `userService.js`). ✔
- Account deletion cascade (`APIController.deleteUser`). ✔
- Tutor session delete (`DELETE /api/tutor/sessions/:id`, used by `TutorHome`). ✔
- Gemini used by the tutor, translator and assistant. ✔
- Agora for calls. ✔
- Public profile allow-list (`profilePrivacy.js`) and `Hide` returning 404. ✔
- I left out claims I couldn't verify: whether email is visible to other users, whether we sell or share data, legal-compliance claims, a minimum age.

Verification:
- `npm run lint`: passes, 0 errors and 0 warnings.
- `npm run verify`: `vite build` succeeds. `tsc` shows 63 errors on this branch and 63 on `main`, an identical list, so nothing new.
- Dev server: `/terms`, `/privacy` and `/register` all return 200.
- **Not done yet:** the manual click-through (new tab, form kept, checkbox not ticked by a link, 360 px in EN and KO, keyboard order). No browser automation was available in the agent's session.
- **Before merge:** Dr. Kim approves the EN and KO text (team rule for Korean copy, plus client sign-off on policy text).

Notes outside this ticket:
- `controller/translateController.js` and `controller/aiAssistantController.js` import `@google/generative-ai` directly. AGENTS.md says only `Service/llmGateway.js` may call Gemini. This was already true before this task and is unchanged here; reporting it so the team can decide whether to open a ticket.
- Terms has no minimum-age rule. If the client wants one (for example 13+ or 18+), it's a one-line addition.
