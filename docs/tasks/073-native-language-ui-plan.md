# Plan: Task 073, UI language from the user's native language (D6KELE-95)

Status: **agent-proposed. The ticket owner, Daniel Lim, approved the plan and D1–D5 (all as recommended) on 2026-11-27. Implemented. Manual browser checks are still pending (see Results).**

Task: [073-native-language-ui.md](073-native-language-ui.md) · Jira: [D6KELE-95](https://dca-6301.atlassian.net/browse/D6KELE-95)

## Findings

- `LanguageProvider` (`app/context/LanguageContext.tsx`) sits **inside** `AuthProvider` in `app/App.tsx`, so it can call `useAuth()` and react to `userId` changes. That includes login, logout, session expiry, and another tab switching users (the `visibilitychange` re-check in `AuthContext`).
- `setLanguage` has exactly two callers: the `AppShell.tsx:285` header button and the `dev/ColorSwatches.tsx:67` button. Every other caller only reads `language` / `t`, so their code stays as it is.
- `GET /api/auth/me` returns `{ id, user }` with no profile fields. The native language therefore has to come from `fetchUserProfilePayload(userId)` (`GET /api/v1/getUserProfile/:id`, owner-only). That function already returns `null` on error and when the user has no profile. **No backend or API change is needed.**
- Create Profile and Edit Profile both send `native_language` (`'English' | 'Korean'`) and know when the save succeeded (`res.errorCode === 0`).
- `docs/design/responsive-audit.md` has a QA console harness that switches language by writing `localStorage.lm_lang`. Once this change lands, the profile will override that key on signed-in pages, so the harness needs updating (see D4).
- `Chat.tsx:218` and `PostcardHub.tsx:970` use the UI `language` to pick a translation target. The ticket puts these out of scope. They will now follow the native language, which is the behavior those screens already assume when the toggle matches the user. I'm not changing them; I'm flagging it so reviewers know.
  - *Review (2026-11-29, Ryan):* Chat's translation was automatic, not on request. It replaced every message (the user's own included) with a translation into the UI language, and each one used a call from the shared daily AI allowance of 20. Without the toggle, learners could no longer see their chats in the language they practice. Decision: **remove chat translation entirely**. Messages are shown exactly as sent, and the header Translator is there for help. Done in this PR (`Chat.tsx`, rule in `design/ui-spec.md`). PostcardHub's on-request "Translate message" button stays unchanged.
- The frontend has no unit-test runner (`verify` = build + typecheck), so this plan doesn't add frontend unit tests. Verification is lint, verify, and the manual checks below.

## Decisions (ticket owner, 2026-11-27: all as recommended)

| # | Question | Options | Recommendation |
|---|---|---|---|
| D1 | Language before login / before a profile exists (login, register, create-profile before save) | (a) Browser locale: `navigator.language` starts with `ko` → `ko`, else `en`. (b) Always English | **(a)**, as the ticket recommends |
| D2 | When the UI switches in Create / Edit Profile | (a) After a **successful save**. (b) Live, as soon as the dropdown changes | **(a)**. Labels on the form don't flip while the user is still editing, and an abandoned edit doesn't change the UI. Edit Profile's AC ("without a reload") is met either way |
| D3 | Flash on reload | (a) Keep `lm_lang` as a **cache of the derived value** for the first paint. The profile always wins. Cleared on logout. (b) No cache: locale until the profile loads | **(a)**, as the ticket recommends |
| D4 | Dev swatch toggle and the QA audit harness | (a) Keep the toggle, **dev builds only** (`import.meta.env.DEV`). It writes a separate override key `lm_lang_dev` that beats the profile, and the harness in `responsive-audit.md` switches to that key. Production ignores the key completely. (b) Remove the toggle; QA uses two accounts only. (c) `?lang=` URL param (dev only) | **(a)**. Keeps fast two-language checks for developers and the audit script, with nothing reachable in production |
| D5 | QA in both languages | Document two test accounts (native English, native Korean) in `docs/development.md`, plus the dev override from D4 | Do both |

## Design

`LanguageContext.tsx`, with the public shape kept for readers:

```ts
interface LanguageContextType {
  language: 'en' | 'ko';
  t: (en: string, ko: string) => string;
  /** Call after a profile save succeeds. 'Korean' → ko, anything else → en. */
  applyNativeLanguage: (nativeLanguage: string | null | undefined) => void;
  // setLanguage removed
}
```

Behavior:

1. **Initial state:** in dev only, `lm_lang_dev` if it is set. Otherwise the cached `lm_lang`. Otherwise the browser locale (D1).
2. **When `useAuth().userId` changes:**
   - `null` (logged out or expired): remove `lm_lang` and go back to the browser locale. This stops one user's language leaking into the next login (AC 5).
   - An id: call `fetchUserProfilePayload(userId)`. If it returns a `native_language`, derive the language, set it and write `lm_lang`. If it returns `null` (no profile yet, or a network error), keep the current value. A `cancelled` flag drops stale responses when the user changes mid-request.
3. `applyNativeLanguage(native)` sets the state and `lm_lang` right away. Create Profile and Edit Profile call it after a successful save (D2). A reload then re-derives the same value from the server (AC 3).
4. **Dev override:** the functions that read and write `lm_lang_dev` only run when `import.meta.env.DEV` is true, and Vite strips them from production builds. When the override is set, it beats the profile.
5. `t` and `language` behave exactly as they do today.
6. Every `localStorage` access stays wrapped in try/catch, matching the current file.

Helper: `export function languageFromNative(native?: string | null): 'en' | 'ko'`, a pure function in the same file.

## Files to change

| File | Change |
|---|---|
| `GG/Frontend/src/app/context/LanguageContext.tsx` | Derivation logic as described above. Remove `setLanguage`. Add `applyNativeLanguage` and the dev override |
| `GG/Frontend/src/app/components/AppShell.tsx` | Remove the toggle `<button>` (about lines 283–289). Change `useLanguage()` to destructure `{ t }` only, or keep `language` if something still uses it |
| `GG/Frontend/src/app/components/CreateProfile.tsx` | Call `applyNativeLanguage(profile.nativeLanguage)` after `createProfile` succeeds, before `navigate('/discover')` |
| `GG/Frontend/src/app/components/EditProfile.tsx` | Call `applyNativeLanguage(nativeLanguage)` after a successful create or update |
| `GG/Frontend/src/app/components/dev/ColorSwatches.tsx` | The toggle sets or clears the dev override (D4a), or is removed (D4b) |
| `docs/design/ui-spec.md` | Under the bilingual rule: the UI language follows the profile native language, and there is no user toggle |
| `docs/design/user-flows.md` / `docs/README.md` features | Mention the rule where the app shell or header is described (I'll check the exact spots during implementation) |
| `docs/development.md` | "Testing in both languages": two test accounts plus the dev override (D5) |
| `docs/design/responsive-audit.md` | The harness writes `lm_lang_dev` instead of `lm_lang` (D4a) |

No migrations, backend files or API contracts change.

## Implementation steps (after approval; each one leaves the app runnable)

1. Context: add `languageFromNative`, the profile-driven effect, `applyNativeLanguage` and the dev override, and keep `setLanguage` temporarily so nothing breaks.
2. Profile forms: call `applyNativeLanguage` on save.
3. Remove the header toggle from AppShell, and switch ColorSwatches to the override. Then delete `setLanguage`.
4. Update the docs.

I'll make one commit per step or squash them (reviewer's choice), each with a `Co-Authored-By` trailer.

## Verification

- `cd GG/Frontend && npm run lint` (must pass) and `npm run verify` (no new type errors).
- Manual check with both servers running, at 360 px and desktop width:
  - Native-English account: nav, headers, Schedule day names, Discover dates are in English. No toggle in the header, and the header doesn't overflow at 360 px.
  - Native-Korean account: the same pages are in Korean.
  - Edit Profile: changing English → Korean and saving switches the UI immediately, and it stays Korean after a reload. Then switch it back.
  - Log out → the login page follows the browser locale. Log in as the other account → that account's language, with no leftover.
  - New account → Create Profile: the form follows the locale, and after saving it follows the chosen native language.
  - Dev: `/dev/colors` toggle works, and `npm run build` output contains no `lm_lang_dev` (grep the `build/` folder).
- Not possible to automate: there's no frontend test runner (see Findings).

## Risks

- **Extra request:** one `getUserProfile` call per app load or login. Small, and owner-only, so no new data is exposed.
- **Profile load failure:** the UI keeps the cached or locale value, which is the same situation as today's default.
- **Cross-tab:** if another tab changes the native language, this tab only picks it up on its next `userId` change or reload. That's acceptable. It could be improved with a `storage` listener, but I'm not proposing that.

## Results (2026-11-27)

What changed:
- `LanguageContext.tsx` derives `language` from the profile's `native_language` (refetched on every `userId` change), falls back to the browser locale, and caches the value in `lm_lang`, which is cleared on logout. `setLanguage` is gone. `applyNativeLanguage` and `setDevLanguageOverride` (dev builds only) are new. Exported helper: `languageFromNative`.
- `AppShell.tsx`: the header toggle is removed.
- `CreateProfile.tsx` and `EditProfile.tsx` call `applyNativeLanguage` after a successful save.
- `dev/ColorSwatches.tsx`: the toggle now sets the dev override, and a new "Use profile language" button clears it.
- Docs: `design/ui-spec.md` (the rule), `development.md` ("Testing in both UI languages"), `design/responsive-audit.md` (the harness uses `lm_lang_dev`). No other doc described the toggle; I checked `features/`, `README.md` and `design/user-flows.md`.

Verification:
- `npm run lint` (GG/Frontend): passes, 0 errors, 0 warnings.
- `npm run verify`: `vite build` succeeds. `tsc --noEmit` fails with the known v5 baseline: 63 errors on this branch and 63 on `main`, an identical list with no new errors (compared by diffing both outputs).
- Production build: `grep -rl lm_lang_dev build/` → 0 files, so the dev override is stripped. `lm_lang` (the cache) is present as expected.
- **Not run yet:** the manual browser checks (both accounts, 360 px, Edit Profile switch and reload, logout/login, Create Profile, `/dev/colors`). The agent's machine had no Docker or MySQL, so the servers couldn't run. Someone with a local DB needs to run the "Verification → Manual" list above before merge.
