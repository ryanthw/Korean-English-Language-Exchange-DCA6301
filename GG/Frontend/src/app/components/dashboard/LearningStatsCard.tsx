import type { ReactNode } from 'react';
import { BarChart3, BookOpen, Gamepad2, Mic, type LucideIcon } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { Skeleton } from '../ui/skeleton';
import { DashboardEmptyState } from './DashboardEmptyState';
import { LevelProgressBar } from './LevelProgressBar';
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
    body = (
      <DashboardEmptyState
        icon={BarChart3}
        message={t(
          'Complete your first game to start tracking progress',
          '첫 게임을 완료하고 학습 기록을 시작해 보세요',
        )}
        actionLabel={t('Play a game', '게임하기')}
        actionTo="/games"
      />
    );
  } else {
    // `!= null` also covers a field left out by the API mapping, which would otherwise render "NaN / 100".
    const score = data.avgPronunciationScore;
    const hasScore = score != null && Number.isFinite(score);
    body = (
      <div className="space-y-4">
        <LevelProgressBar level={data.level} xpIntoLevel={data.xpIntoLevel} xpPerLevel={data.xpPerLevel} />
        <dl className="grid grid-cols-3 gap-2">
          <StatTile icon={BookOpen} label={t('Words learned', '배운 단어')}>
            {formatNumber(data.wordsLearned, language)}
          </StatTile>
          <StatTile icon={Gamepad2} label={t('Games played', '플레이한 게임')}>
            {formatNumber(data.gamesPlayed, language)}
          </StatTile>
          <StatTile
            icon={Mic}
            label={t('Avg. pronunciation', '평균 발음 점수')}
            note={hasScore ? undefined : t('No drills yet', '아직 기록 없음')}
          >
            {hasScore ? (
              <>
                {Math.round(score)}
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
        <CardTitle className="font-semibold">{t('Learning stats', '학습 통계')}</CardTitle>
      </CardHeader>
      <CardContent className="pb-5">{body}</CardContent>
    </Card>
  );
}

interface StatTileProps {
  icon: LucideIcon;
  label: string;
  note?: string;
  children: ReactNode;
}

// The label comes first in the DOM so screen readers pair it with its value;
// `order-*` keeps the value visually above the label.
// min-h fits a two-line label (narrow screens, Korean); keep it equal to the skeleton tile height.
function StatTile({ icon: Icon, label, note, children }: StatTileProps) {
  return (
    <div className="flex min-h-[100px] min-w-0 flex-col gap-1 rounded-lg bg-muted p-2.5">
      <Icon className="order-1 h-4 w-4 text-muted-foreground" aria-hidden />
      <dt className="order-3 text-xs leading-tight text-muted-foreground break-keep">{label}</dt>
      <dd className="order-2 text-lg font-semibold leading-tight text-foreground">{children}</dd>
      {note ? <dd className="order-4 text-[11px] leading-tight text-muted-foreground break-keep">{note}</dd> : null}
    </div>
  );
}
