import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { Award, Trophy } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '../ui/card';
import { Skeleton } from '../ui/skeleton';
import { FadeIn } from '../motion/FadeIn';
import { PRESS_CLASS } from '../motion/motionPresets';
import { AnimatedProgress } from '../motion/AnimatedProgress';
import { CardIconBadge } from './CardIconBadge';
import { DashboardEmptyState } from './DashboardEmptyState';
import { useEmptyStateCopy } from './emptyStates';
import { formatNumber } from './learningStats';
import { badgeProgressPercent, formatEarnedDate, isMilestonesEmpty, tierLabel } from './milestones';
import type { Milestones } from './types';

// Milestones widget (features/home-dashboard.md → Integration contract, D6KELE-46, task 017).
// Badge names come from the data; translating the badge catalog is out of scope.

interface MilestonesCardProps {
  data?: Milestones;
  loading?: boolean;
}

// Two columns (recent | next) when the card spans two grid columns at lg; stacked below that.
const SECTIONS = 'grid gap-6 lg:grid-cols-2';

export function MilestonesCard({ data, loading }: MilestonesCardProps) {
  const { t, language } = useLanguage();
  const emptyCopy = useEmptyStateCopy();

  let body: ReactNode;
  if (loading) {
    body = (
      <div className={SECTIONS}>
        {/* Row heights match the loaded rows: a recent badge (name + tier/date line), a next badge (icon height). */}
        {['h-[46px]', 'h-10'].map((rowHeight) => (
          <div key={rowHeight} className="space-y-3">
            <Skeleton className="h-5 w-28" />
            {[0, 1].map((row) => (
              <Skeleton key={row} className={`${rowHeight} w-full`} />
            ))}
          </div>
        ))}
      </div>
    );
  } else if (!data || isMilestonesEmpty(data)) {
    body = <DashboardEmptyState icon={Trophy} {...emptyCopy.milestones} />;
  } else {
    body = (
      <div className={SECTIONS}>
        <section className="min-w-0 space-y-3">
          <h3 className="text-sm font-medium text-muted-foreground">{t('Recent badges', '최근 배지')}</h3>
          {data.recent.length === 0 ? (
            // The usual brand-new user: no badge yet, but level badges already in "Next up" (task 017, D5).
            <p className="text-sm text-muted-foreground break-keep">
              {t('No badges yet. Keep going!', '아직 받은 배지가 없어요. 계속 도전해 보세요!')}
            </p>
          ) : (
            <ul className="space-y-3">
              {data.recent.map((b) => (
                <li key={b.badgeId} className="flex items-center gap-3">
                  <BadgeIcon icon={b.icon} />
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="truncate text-sm font-medium" title={b.name}>
                      {b.name}
                    </p>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                      <Badge variant="outline">{tierLabel(b.tier, t)}</Badge>
                      <time dateTime={b.earnedAt}>{formatEarnedDate(b.earnedAt, language)}</time>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        {data.next.length > 0 ? (
          <section className="min-w-0 space-y-3">
            <h3 className="text-sm font-medium text-muted-foreground">{t('Next up', '다음 목표')}</h3>
            <ul className="space-y-3">
              {data.next.map((b) => {
                const progress = formatNumber(b.progress, language);
                const goal = formatNumber(b.goal, language);
                return (
                  <li key={b.badgeId} className="flex items-center gap-3">
                    <BadgeIcon icon={b.icon} />
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex items-center gap-2">
                        <p className="min-w-0 flex-1 truncate text-sm font-medium" title={b.name}>
                          {b.name}
                        </p>
                        <Badge variant="outline">{tierLabel(b.tier, t)}</Badge>
                        <span className="shrink-0 text-xs tabular-nums text-muted-foreground" aria-hidden>
                          {progress} / {goal}
                        </span>
                      </div>
                      <AnimatedProgress
                        tone="gold"
                        value={badgeProgressPercent(b.progress, b.goal)}
                        aria-label={t(`${b.name}: ${progress} of ${goal}`, `${b.name}: ${goal}개 중 ${progress}개`)}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null}
      </div>
    );
  }

  return (
    <Card className="gap-4">
      <CardHeader className="pt-5">
        <div className="flex min-w-0 items-center gap-2">
          <CardIconBadge icon={Trophy} tone="gold" />
          <CardTitle className="font-semibold">{t('Milestones', '마일스톤')}</CardTitle>
        </div>
        <CardAction className="flex">
          <Button asChild variant="link" size="sm" className={`h-auto p-0 leading-none ${PRESS_CLASS}`}>
            <Link to="/games/profile">{t('View all badges', '모든 배지 보기')}</Link>
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="pb-5">{loading ? body : <FadeIn>{body}</FadeIn>}</CardContent>
    </Card>
  );
}

/** The badge's emoji, or a generic award icon when it has none. Decorative: the name is the label. */
function BadgeIcon({ icon }: { icon: string | null }) {
  return (
    <span
      className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent-gold-soft text-xl text-accent-gold"
      aria-hidden
    >
      {icon ? icon : <Award className="h-5 w-5" />}
    </span>
  );
}
