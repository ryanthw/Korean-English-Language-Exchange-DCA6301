import type { ReactNode } from 'react';
import { CheckCircle2, Flame } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { Skeleton } from '../ui/skeleton';
import { DashboardEmptyState } from './DashboardEmptyState';
import { useEmptyStateCopy } from './emptyStates';
import { normalizeStreakDays, streakDaysLabel } from './streak';
import type { Streak } from './types';

interface StreakCardProps {
  data?: Streak;
  loading?: boolean;
}

// min-h-40 matches DashboardEmptyState's minimum height, so the card doesn't jump between states.
const BODY_HEIGHT = 'min-h-40';

export function StreakCard({ data, loading }: StreakCardProps) {
  const { t, language } = useLanguage();
  const emptyCopy = useEmptyStateCopy();

  const days = normalizeStreakDays(data?.days);

  let body: ReactNode;
  if (loading) {
    body = (
      <div className={`flex ${BODY_HEIGHT} flex-col items-center justify-center gap-3`}>
        <Skeleton className="h-12 w-12 rounded-full" />
        <Skeleton className="h-7 w-24" />
        <Skeleton className="h-4 w-48 max-w-full" />
      </div>
    );
  } else if (!data || days === 0) {
    body = <DashboardEmptyState icon={Flame} {...emptyCopy.streak} />;
  } else {
    body = (
      <div className={`flex ${BODY_HEIGHT} flex-col items-center justify-center gap-3 text-center`}>
        <span className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-muted text-primary">
          <Flame className="h-6 w-6" aria-hidden />
        </span>
        <p className="text-2xl font-semibold leading-tight text-foreground">{streakDaysLabel(days, language)}</p>
        {data.practicedToday ? (
          <p className="flex items-center gap-1.5 text-sm font-medium text-foreground">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden />
            <span>{t('Practiced today ✓', '오늘 연습 완료 ✓')}</span>
          </p>
        ) : (
          <p className="max-w-xs text-sm text-muted-foreground break-keep">
            {t('Practice today to keep your streak', '오늘 연습하고 연속 기록을 이어가세요')}
          </p>
        )}
      </div>
    );
  }

  return (
    <Card className="gap-4">
      <CardHeader className="pt-5">
        <CardTitle className="font-semibold">{t('Streak', '연속 학습')}</CardTitle>
      </CardHeader>
      <CardContent className="pb-5">{body}</CardContent>
    </Card>
  );
}
