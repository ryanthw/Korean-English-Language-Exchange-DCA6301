# UI Specification

Requirements R-03, R-04 (bilingual, extensible UI). The refreshed UI is a **secondary** goal. New features must fit the existing v5 design system rather than introduce a new one.

## Prototype references

- **Mid-level prototype (Figma):** https://www.figma.com/proto/ft66BYaAdU2rQSlI1Fpzge/Mid-Level-Prototype?node-id=35-3&starting-point-node-id=4%3A2983
- The prototype is the visual reference for layout. This spec and [user-flows.md](user-flows.md) define behavior. If they conflict, ask the team.

## Design system (existing — reuse it)

| Element | Use |
|---|---|
| Components | shadcn/ui-style Radix wrappers in `GG/Frontend/src/app/components/ui/` (`button`, `card`, `dialog`, `tabs`, `badge`, `progress`, `scroll-area`, `sonner` toasts, `chart` (Recharts), …). Don't add another component library. MUI is installed but legacy. Don't use it in new code. |
| Styling | Tailwind CSS v4 utility classes. Design tokens are CSS variables in `src/styles/theme.css` (`--primary`, `--muted`, `--destructive`, `--radius`, …). **Use tokens, not hex values.** |
| Icons | `lucide-react` |
| Layout shell | `Layout.tsx` / `AppShell.tsx` (sidebar nav + content). New pages are child routes under `RequireAuthLayout` → `Layout` in `src/app/routes.tsx`. |
| Animation | `motion` (sparingly), `canvas-confetti` for achievements (already used in games) |
| Charts | `components/ui/chart.tsx` (Recharts) for the dashboard progress chart |
| Avatars | `UserAvatar.tsx` + `utils/profileImage.ts` |

## Internationalization (EN / KO)

- **Every user-visible string** in new UI uses `const { t } = useLanguage()` → `t('English', '한국어')` (`context/LanguageContext.tsx`). No hard-coded single-language strings.
- Korean copy for new screens: developers write drafts. **Dr. Kim (client) reviews** all Korean UI text before release (team decision 2026-10-11).
- The *target* language of practice (tutor, voice) is data (`targetLanguage`), separate from the *UI* language (`language` in `LanguageContext`). Never assume target = Korean.

## Responsiveness and accessibility

- Mobile first. Every new page must work at **360 px** wide with no horizontal scroll. (A known v5 issue: Discover clips at unusual resolutions.)
- All controls reachable by keyboard. The mic button toggles with Enter/Space.
- Visible focus rings (`--ring`). Text contrast ≥ 4.5:1.
- Tutor corrections are not shown by color alone. Use an icon/label ("Correction") as well as color.
- Loading, empty and error states on every data-driven widget. AI errors (429/503) show a friendly retry message, not a stack trace.

## New screens

| Route | Screen | Notes |
|---|---|---|
| `/home` | Home Dashboard | Replaces current `DashboardHome.tsx` content. Widgets per features/home-dashboard.md |
| `/tutor` | Tutor home: scenario picker + free-conversation button + history list | Scenario cards show title in UI language, difficulty badge |
| `/tutor/:sessionId` | Tutor conversation | Chat bubbles (reuse the `Chat.tsx` look). Learner bubble shows inline correction + expandable feedback notes. Mic button (tap to start/stop, auto-send), speaker toggle, End session button. Privacy notice banner on first visit |
| `/tutor/:sessionId/summary` | Session summary | Summary text, corrections recap, new words, XP earned, "Practice again" |
| `/tutor/vocabulary` | Vocabulary list | Filter mastered / learning |

Add "AI Tutor" to the sidebar navigation in `Layout.tsx`.
