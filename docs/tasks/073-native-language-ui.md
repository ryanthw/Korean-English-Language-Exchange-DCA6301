# Task 073: Remove the 한국어/English toggle and set the UI language from the user's native language (D6KELE-95)

**Jira:** [D6KELE-95](https://dca-6301.atlassian.net/browse/D6KELE-95) (Task, Frontend) · **Epic:** [D6KELE-33](https://dca-6301.atlassian.net/browse/D6KELE-33) Consistent, easy user flow · **Owner:** Daniel Lim · **Reporter:** Ryan Walker · **Labels:** frontend, i18n, ux

This file copies the Jira ticket so the repo has the scope. Jira is the source if they ever disagree.

## Why

At the last demo, the professor recommended removing the option to switch the site's display language. Right now the app shell header (upper right) has a `한국어` / `English` button that switches every menu, header, label and subtitle. The display language should instead follow the user's **native language**:

- Learning Korean → native English → UI in **English**
- Learning English → native Korean → UI in **Korean**

## Current state

- `GG/Frontend/src/app/context/LanguageContext.tsx` holds `language: 'en' | 'ko'`, saves it in `localStorage` (`lm_lang`), defaults to `en`, and exposes `setLanguage` and `t(en, ko)`.
- The toggle button is in `GG/Frontend/src/app/components/AppShell.tsx` (around line 285). The dev color-swatch page (`components/dev/ColorSwatches.tsx`, task 050) also has a toggle.
- About 50 components call `t()`. `Discover.tsx` and `Schedule.tsx` also read `language` directly for date and day names. No component code needs to change; only the source of `language` does.
- The profile already stores `native_language` (`English` | `Korean`), loaded through `api/profileApi.ts`.

## Scope

1. Remove the language toggle button from `AppShell`. Check the header layout at 360 px after it's gone.
2. Derive `language` from the signed-in user's profile `native_language` (`Korean` → `ko`, otherwise `en`). Keep `t()` and `language` working the same for every existing caller.
3. Update the language right away when the user changes their native language in Create Profile / Edit Profile.
4. Remove the manual `setLanguage` path and the `lm_lang` preference (or use it only as a cache of the derived value; see the open questions). Remove or keep the dev-page toggle (see the open questions).
5. Update `docs/` where the toggle is described (UI spec / features).

## Open questions (ticket owner decides and records the answer in the plan doc)

- **Before login or profile setup** (login, signup, create profile before saving): which language? *Recommendation:* use the browser locale (`navigator.language` starts with `ko` → Korean, otherwise English), and switch to the profile value once it loads.
- **Flash on reload:** the profile loads after the first render. *Recommendation:* cache the last derived value in `lm_lang` so the first paint matches, then let the profile override it.
- **Dev swatch page toggle:** *Recommendation:* keep it, since it is dev-only and helps check both languages, or switch it to a URL param.
- **Testing in both languages:** without the toggle, QA needs two test accounts (one native-English, one native-Korean). Note this in `docs/development.md`.

## Out of scope

- Tutor conversation, STT/TTS and translation language logic (those already use native/learning language, not the UI language).
- Adding any new UI languages.

## Acceptance criteria

- [ ] No language toggle appears anywhere in the signed-in app.
- [ ] A user whose native language is English sees the whole UI (nav, headers, buttons, dates on Schedule/Discover) in English. A native-Korean user sees it in Korean.
- [ ] Changing the native language in Edit Profile switches the UI language without a reload, and it persists after a reload.
- [ ] Pre-login pages follow the decided fallback rule.
- [ ] Logging out and logging in as a user with the other native language shows that user's language (no leftover value from the previous user).
- [ ] `npm run lint` and `npm run verify` pass in `GG/Frontend`. The flow is checked at 360 px with both a native-English and a native-Korean account.
