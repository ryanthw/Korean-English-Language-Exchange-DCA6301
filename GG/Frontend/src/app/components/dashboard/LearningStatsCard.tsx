import type { ReactNode } from 'react';
import { BarChart3, BookOpen, Gamepad2, Mic } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { Skeleton } from '../ui/skeleton';
import { FadeIn } from '../motion/FadeIn';
import { CountUp } from '../motion/CountUp';
import { CardIconBadge } from './CardIconBadge';
import { DashboardEmptyState } from './DashboardEmptyState';
import { useEmptyStateCopy } from './emptyStates';
import { LevelProgressBar } from './LevelProgressBar';
import { StatTile } from './StatTile';
import { formatNumber, isLearningStatsEmpty } from './learningStats';

// Copied from features/home-dashboard.md → "Integration contract". Replace with the
// import from api/dashboardApi.ts once D6KELE-24 adds it.
export interface LearningStats {
  wordsLearned: number;
  gamesPlayed: number;
  xp: number;
  level: number;
  xpIntoLevel: number;
  xpPerLevel: number;
  avgPronunciationScore: number | null;
}

interface LearningStatsCardProps {
  data?: LearningStats;
  loading?: boolean;
}

export function LearningStatsCard({ data, loading }: LearningStatsCardProps) {
  const { t, language } = useLanguage();
  const emptyCopy = useEmptyStateCopy();
  const fmt = (n: number) => formatNumber(n, language);

  let body: ReactNode;
  if (loading) {
    body = (
      <div className="space-y-4">
        <div className="space-y-2">
          <Skeleton className="h-5 w-48" />
          <Skeleton className="h-2 w-full" />
        </div>
        <div className="grid grid-cols-3 gap-2">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-[100px]" />
          ))}
        </div>
      </div>
    );
  } else if (!data || isLearningStatsEmpty(data)) {
    body = <DashboardEmptyState icon={BarChart3} {...emptyCopy.learning} />;
  } else {
    // `!= null` also covers a field left out by the API mapping, which would otherwise render "NaN / 100".
    const score = data.avgPronunciationScore;
    const hasScore = score != null && Number.isFinite(score);
    body = (
      <div className="space-y-4">
        <LevelProgressBar level={data.level} xpIntoLevel={data.xpIntoLevel} xpPerLevel={data.xpPerLevel} />
        <dl className="grid grid-cols-3 gap-2">
          <StatTile icon={BookOpen} tone="green" label={t('Words learned', '배운 단어')}>
            <CountUp value={data.wordsLearned} format={fmt} />
          </StatTile>
          <StatTile icon={Gamepad2} tone="green" label={t('Games played', '플레이한 게임')}>
            <CountUp value={data.gamesPlayed} format={fmt} />
          </StatTile>
          <StatTile
            icon={Mic}
            tone="green"
            label={t('Avg. pronunciation', '평균 발음 점수')}
            note={hasScore ? undefined : t('No drills yet', '아직 기록 없음')}
          >
            {hasScore ? (
              <>
                <CountUp value={Math.round(score)} format={fmt} />
                <span className="text-xs font-normal text-muted-foreground"> / 100</span>
              </>
            ) : (
              '—'
            )}
          </StatTile>
        </dl>
      </div>
    );
  }

  return (
    <Card className="gap-4">
      <CardHeader className="pt-5">
        <div className="flex min-w-0 items-center gap-2">
          <CardIconBadge icon={BarChart3} tone="green" />
          <CardTitle className="font-semibold">{t('Learning stats', '학습 통계')}</CardTitle>
        </div>
      </CardHeader>
      <CardContent className="pb-5">{loading ? body : <FadeIn>{body}</FadeIn>}</CardContent>
    </Card>
  );
}
