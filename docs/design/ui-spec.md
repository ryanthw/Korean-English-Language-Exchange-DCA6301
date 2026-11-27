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

## Color tokens

Accent and status colors are CSS variables in `src/styles/theme.css`, with light values in `:root` and dark values in `.dark`. Each one is also a Tailwind class (`bg-accent-blue-soft`, `text-accent-blue`, `bg-success`, …). Added in task 050.

**Families and what they mean.** Use the same family for the same idea everywhere, so users learn the colors.

| Family | Meaning | Examples |
|---|---|---|
| `accent-orange` | Streak, momentum | Streak card, "keep your streak" nudges |
| `accent-green` | Learning progress | Learning stats, vocabulary mastered |
| `accent-blue` | Social: partners, chat, meetings | Social stats, Up next, partner actions, primary v5 buttons |
| `accent-gold` | Achievements | Milestones, badges, XP, levels |
| `accent-purple` | AI Tutor | Tutor entry points, tutor recommendations |
| `success` / `warning` / `info` | Status (aliases of green / orange / blue) | Saved, needs attention, tips |
| `destructive` (existing) | Errors and destructive actions | Delete, failed request |

**Three tokens per family** (`X` = the family name, e.g. `accent-blue`):

| Token | Use it for |
|---|---|
| `X-soft` | Tinted backgrounds: tiles, badges, icon chips. Put `text-X` or normal `text-foreground` on top |
| `X` (strong) | Icons, colored text and solid fills on `bg-card`, `bg-background` or `X-soft` |
| `X-foreground` | Text and icons on a solid `bg-X` (e.g. a solid button: `bg-accent-blue text-accent-blue-foreground`) |

**Rules**

- **Never color alone.** Every colored state also has an icon or a label (see Responsiveness and accessibility below).
- Every pair above is ≥ 4.5:1 in light and dark. To check after changing a value: `cd GG/Frontend && npm run check:contrast` (prints the table and fails under 4.5:1). Don't put colored text on other combinations (e.g. `text-accent-green` on `bg-accent-blue-soft`) without checking.
- No Tailwind palette classes (`bg-orange-100`, `text-blue-600`) in new code. Use a token. If no token fits, add one here and in `theme.css`.
- Plain `bg-accent` / `text-accent-foreground` is **not** a family: it is shadcn's grey hover color (menus, ghost buttons).
- Keep loading skeletons neutral (`bg-muted`).
- `text-muted-foreground` is under 4.5:1 on the light `accent-blue-soft`, `accent-purple-soft` and `info-soft` backgrounds (4.39, 4.36, 4.39). On any soft tile use `text-foreground` for labels and notes.
- Orange also means "needs attention soon", not only streaks: the meeting-soon recommendation is orange even though meetings are otherwise blue.

**Home Dashboard mapping (task 051).** Components take a `Tone` from `components/ui/tone.ts` (`tone="green"`, `TONE[tone].soft`), never a class built by hand. Header badge: `CardIconBadge`.

| Widget | Tone |
|---|---|
| Streak | orange |
| Learning stats (tiles, level bar) | green |
| Social stats | blue |
| Milestones (badge chips, progress bars) | gold |
| Trends | Activities = green, XP = gold |
| Up next, My profile | blue |
| Activity feed | dot per event: social = blue, games = green, badges/quests = gold |
| Quick links | icon in its section's color (Games green, AI Tutor purple, the rest blue) |
| For you | neutral header; each card by `reasonKey` (`RECOMMENDATION_TONE`) |
- To preview every token in both themes, run the dev server and open `/dev/colors` (dev builds only).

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
