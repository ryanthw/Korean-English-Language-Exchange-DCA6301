import { Award, BookOpen, Flame, Info, Sparkles, TriangleAlert, CircleCheck, Users, type LucideIcon } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { Button } from '../ui/button';

// Dev-only swatch page for the task 050 color tokens (registered in routes.tsx only when
// import.meta.env.DEV). Each panel sets its own class ("light" or "dark"), so both themes show
// side by side whatever the app theme is. Class names are written out in full so Tailwind
// generates them.

interface Swatch {
  token: string;
  icon: LucideIcon;
  en: string;
  ko: string;
  soft: string;
  strong: string;
  solid: string;
}

const SWATCHES: Swatch[] = [
  { token: 'accent-blue', icon: Users, en: 'Social', ko: '소셜', soft: 'bg-accent-blue-soft', strong: 'text-accent-blue', solid: 'bg-accent-blue text-accent-blue-foreground' },
  { token: 'accent-green', icon: BookOpen, en: 'Learning', ko: '학습', soft: 'bg-accent-green-soft', strong: 'text-accent-green', solid: 'bg-accent-green text-accent-green-foreground' },
  { token: 'accent-orange', icon: Flame, en: 'Streak', ko: '연속 학습', soft: 'bg-accent-orange-soft', strong: 'text-accent-orange', solid: 'bg-accent-orange text-accent-orange-foreground' },
  { token: 'accent-purple', icon: Sparkles, en: 'AI Tutor', ko: 'AI 튜터', soft: 'bg-accent-purple-soft', strong: 'text-accent-purple', solid: 'bg-accent-purple text-accent-purple-foreground' },
  { token: 'accent-gold', icon: Award, en: 'Achievements', ko: '업적', soft: 'bg-accent-gold-soft', strong: 'text-accent-gold', solid: 'bg-accent-gold text-accent-gold-foreground' },
  { token: 'success', icon: CircleCheck, en: 'Success', ko: '성공', soft: 'bg-success-soft', strong: 'text-success', solid: 'bg-success text-success-foreground' },
  { token: 'warning', icon: TriangleAlert, en: 'Warning', ko: '경고', soft: 'bg-warning-soft', strong: 'text-warning', solid: 'bg-warning text-warning-foreground' },
  { token: 'info', icon: Info, en: 'Info', ko: '정보', soft: 'bg-info-soft', strong: 'text-info', solid: 'bg-info text-info-foreground' },
];

function Panel({ dark }: { dark: boolean }) {
  const { t } = useLanguage();
  return (
    <section className={`${dark ? 'dark' : 'light'} min-w-0 flex-1 rounded-xl border bg-background p-4 text-foreground`}>
      <h2 className="mb-3">{dark ? t('Dark', '다크') : t('Light', '라이트')}</h2>
      <ul className="space-y-3">
        {SWATCHES.map(({ token, icon: Icon, en, ko, soft, strong, solid }) => (
          <li key={token} className="rounded-lg border bg-card p-3 text-card-foreground">
            <code className="mb-2 block text-xs text-muted-foreground">--{token}</code>
            <div className="flex flex-wrap items-center gap-2">
              <span className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-sm ${soft} ${strong}`}>
                <Icon className="size-4" aria-hidden="true" />
                {t(en, ko)}
              </span>
              <span className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-sm ${soft} text-foreground`}>
                <Icon className={`size-4 ${strong}`} aria-hidden="true" />
                {t('Body text', '본문')}
              </span>
              <span className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-sm ${solid}`}>
                <Icon className="size-4" aria-hidden="true" />
                {t('Solid', '채움')}
              </span>
              <span className={`text-sm ${strong}`}>{t('Text on card', '카드 위 텍스트')}</span>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function ColorSwatches() {
  const { language, setDevLanguageOverride, t } = useLanguage();
  return (
    <main className="min-h-full overflow-y-auto bg-background p-4 text-foreground">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h1>{t('Color tokens (dev only)', '색상 토큰 (개발용)')}</h1>
        <div className="flex gap-2">
          {/* Dev-only override over the profile language (task 073, D4). */}
          <Button variant="outline" size="sm" onClick={() => setDevLanguageOverride(language === 'en' ? 'ko' : 'en')}>
            {language === 'en' ? '한국어' : 'English'}
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setDevLanguageOverride(null)}>
            {t('Use profile language', '프로필 언어 사용')}
          </Button>
        </div>
      </div>
      <div className="flex flex-col gap-4 md:flex-row">
        <Panel dark={false} />
        <Panel dark />
      </div>
    </main>
  );
}
