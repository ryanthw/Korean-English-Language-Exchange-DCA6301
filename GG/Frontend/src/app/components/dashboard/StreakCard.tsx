import type { ReactNode } from 'react';
import { Flame } from 'lucide-react';
import { motion } from 'motion/react';
import { useLanguage } from '../../context/LanguageContext';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { Skeleton } from '../ui/skeleton';
import { FadeIn } from '../motion/FadeIn';
import { useMotionSafe } from '../motion/useMotionSafe';
import { CardIconBadge } from './CardIconBadge';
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
// One pulse when today's practice is done (task 052, D3). Decoration, not UI feedback, so it may
// run longer than 300 ms; it plays once on mount and not at all with reduced motion.
const PRACTICED_PULSE = { scale: [1, 1.15, 1] };
const PULSE_DURATION = 0.6;

export function StreakCard({ data, loading }: StreakCardProps) {
  const { t, language } = useLanguage();
  const emptyCopy = useEmptyStateCopy();
  const { reduced } = useMotionSafe();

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
        <motion.span
          className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-accent-orange-soft text-accent-orange"
          animate={data.practicedToday && !reduced ? PRACTICED_PULSE : undefined}
          transition={{ duration: PULSE_DURATION, ease: 'easeInOut' }}
        >
          <Flame className="h-6 w-6" aria-hidden />
        </motion.span>
        <p className="text-2xl font-semibold leading-tight text-foreground">{streakDaysLabel(days, language)}</p>
        {data.practicedToday ? (
          <p className="text-sm font-medium text-foreground">
            {t('Practiced today ✓', '오늘 연습 완료 ✓')}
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
        <div className="flex min-w-0 items-center gap-2">
          <CardIconBadge icon={Flame} tone="orange" />
          <CardTitle className="font-semibold">{t('Streak', '연속 학습')}</CardTitle>
        </div>
      </CardHeader>
      <CardContent className="pb-5">{loading ? body : <FadeIn>{body}</FadeIn>}</CardContent>
    </Card>
  );
}
