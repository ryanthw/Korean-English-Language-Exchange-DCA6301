# Plan: Task 057, dark mode theme switcher (D6KELE-93)

**Status:** approved by Brock Stoller, including the decisions below (recorded 2026-11-30), and implemented. See "Code review follow-ups" for later changes. Task file: [`057-dark-mode-switcher.md`](057-dark-mode-switcher.md). Branch: `task/057-dark-mode-switcher` (from `origin/main` at c273ff0).

## Findings (checked against current main)

- Dependencies are met: tasks 054 and 055 are merged. `AppShell.tsx`, `Login.tsx` and `Register.tsx` use theme tokens (the only gradients left use `accent-*` tokens). The earlier plan's "pages not on tokens yet" risk is gone.
- `App.tsx` nests `AuthProvider > LanguageProvider > TranslatorProvider > AIAssistantProvider` and mounts `<Toaster>` imported **directly from `sonner`**, not from `components/ui/sonner.tsx`. The wrapper (which reads `useTheme()`) is unused, so toasts will not follow the theme until `App.tsx` switches to it.
- `next-themes` 0.4.6 is a dependency. Nothing mounts `ThemeProvider`; nothing adds `.dark`.
- `theme.css` has `@custom-variant dark (&:is(.dark *))` (descendants only), so the class must be on `<html>`, which `attribute="class"` does.
- **There is no language switch UI** in `AppShell` or on Login/Register (language comes from `LanguageContext`/profile). The ticket says "next to the language switch"; the header's right-hand icon group (Translator, Profile, ...) is the closest place. See decision 2.
- `index.html` is static Vite output. `next-themes` injects its pre-paint script only at React render time, so a client-rendered SPA can still flash light on first paint. A small inline script in `index.html` `<head>` is needed (and `next-themes` then takes over).
- `ui/chart.tsx` already keys its theme map on `.dark`, so charts should follow once the class is set; verify on screen.
- Frontend tests now exist (Vitest, task 075; `npm test`).

## Decisions (approved as recommended)

1. **Control shape.** Chosen: one icon button opening a `dropdown-menu` with Light / Dark / System radio items (current choice checked; trigger icon shows the resolved theme). Alternative: a 3-button `toggle-group` (about 110 px, too wide for a 360 px header that already holds several icon buttons).
2. **Placement.** Header icon group in `AppShell`, before the Profile button (no language switch exists to sit next to). On Login/Register: a small top-right control, theme only (adding a language switch there would be a new feature, not in this ticket).
3. **Storage key.** `lm_theme`, to match `lm_lang`. (`next-themes` default is `theme`.)

## Proposed changes

| # | File | Change |
|---|---|---|
| 1 | `app/App.tsx` | Wrap in `ThemeProvider` (`attribute="class"`, `defaultTheme="system"`, `enableSystem`, `storageKey="lm_theme"`) beside `LanguageProvider`. Import `Toaster` from `components/ui/sonner`, keeping `richColors position="top-center"`. |
| 2 | `app/components/ThemeSwitcher.tsx` (new) | Control from decision 1. `components/ui/dropdown-menu` + `button`, lucide `Sun/Moon/Monitor`, `t('Light','라이트')` / `t('Dark','다크')` / `t('System','시스템')`, `aria-label` `t('Theme','테마')`. Mount-guard before reading `resolvedTheme` to avoid an icon mismatch. |
| 3 | `app/components/AppShell.tsx` | Render `<ThemeSwitcher />` in the header icon group. |
| 4 | `Login.tsx`, `Register.tsx` | Render `<ThemeSwitcher />` top-right. |
| 5 | `GG/Frontend/index.html` | Inline `<head>` script: read `localStorage['lm_theme']` (fallback `prefers-color-scheme`), add `dark` to `<html>` before first paint, in try/catch. Same key/class as the provider, noted in a comment. |
| 6 | `src/styles/theme.css` | Review `.dark` values: `--card` equals `--background` (0.145), so cards separate only by border. If the contrast check (script from task 050) fails, lift card/popover slightly. Only change what fails. |
| 7 | Tests | A Vitest test for the pure part (resolve stored value to light/dark/system and the pre-paint logic if extracted to a small function). Component behavior is checked manually below. |

No backend, migration, model or API changes.

## Verification

- `cd GG/Frontend && npm run lint`, `npm test`, `npm run verify`. `verify` may already have `tsc` errors on main; I will diff the error list and confirm the count does not grow.
- Production build served statically: hard reload in dark mode, confirm no light flash (AC3). Passenger itself cannot be tested locally; I will say so in the report.
- Switch Light/Dark/System with no reload; reload; logout/login; flip the OS setting while on System (AC1, AC2).
- Keyboard: Tab to the control, Enter/Space to open, arrows, Escape; screen-reader name (AC4).
- English and Korean at 360 px, no horizontal scroll; open a dialog, dropdown, popover, sheet and a toast in dark mode; a chart in dark mode.

## Risks

- Header space at 360 px: one more icon button may overflow. Check first; if it does, that is a design call for the team.
- `localStorage` blocked (private window): inline script and provider both swallow the error and fall back to the system theme.
- Two sources of truth for first paint (inline script and `next-themes`) must use the same key and class.

## Code review follow-ups (PR #85, 2026-11-30)

- **Header at 360 px.** The new button cut the app name to "LangMatch ..." in English and Korean (124 px available, 161 px needed). Decision (Brock Stoller): tighten the header below 640 px (side padding, no icon gap, 32 px tap targets) and keep the button where it is. The name now fits in both languages. The English tagline still truncates at 360 px.
- **AI Tutor screens** moved to theme tokens (`ui-spec.md` → Color tokens), so they follow dark mode. `tutorThemeTokens.test.ts` keeps fixed palette classes out of them.
- **Pre-paint script:** blocked storage now falls back to the system theme, and an unknown saved value is removed before `next-themes` reads it. `theme.test.ts` runs the script from `index.html`; the unused `resolveTheme` helper is gone.
- **`/dev/colors`:** `theme.css` applies the light tokens to `.light` too, so the "Light" panel stays light inside a dark page.

## Notes outside this ticket

- `Toaster` in `App.tsx` bypassed `ui/sonner.tsx`; fixed here since toast theming is in scope.
