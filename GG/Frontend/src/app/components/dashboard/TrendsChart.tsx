import { lazy, Suspense, type ReactNode } from 'react';
import { TrendingUp } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { Skeleton } from '../ui/skeleton';
import { FadeIn } from '../motion/FadeIn';
import { ToggleGroup, ToggleGroupItem } from '../ui/toggle-group';
import { useIsMobile } from '../ui/use-mobile';
import { CardIconBadge } from './CardIconBadge';
import { DashboardEmptyState } from './DashboardEmptyState';
import { useEmptyStateCopy } from './emptyStates';
import { formatNumber } from './learningStats';
import { isTrendsEmpty, NARROW_MAX_WEEKS, plotPoints, trendTotals } from './trends';
import type { DashboardRange, Trends } from './types';

interface TrendsChartProps {
  data?: Trends;
  loading?: boolean;
  range: DashboardRange;
  onRangeChange: (r: DashboardRange) => void;
}

const RANGES: DashboardRange[] = ['7d', '30d', 'all'];

// Recharts is only loaded when a chart is drawn, so it isn't in the main bundle (plan D7).
const TrendsPlot = lazy(() => import('./TrendsPlot').then((m) => ({ default: m.TrendsPlot })));

// Trends card (task 011): range toggle, the plot (TrendsPlot, plan D1) and a text summary.
// Loading replaces only the plot and summary, so the header and range toggle don't move while a
// new range loads (plan D2). The toggle stays usable in the empty state (D3).
export function TrendsChart({ data, loading, range, onRangeChange }: TrendsChartProps) {
  const { t, language } = useLanguage();
  const emptyCopy = useEmptyStateCopy();
  const narrow = useIsMobile();

  const rangeLabels: Record<DashboardRange, string> = {
    '7d': t('7 days', '7일'),
    '30d': t('30 days', '30일'),
    all: t('All time', '전체'),
  };
  // Data for another range is stale while the new range loads: show the skeleton, not old bars.
  const isLoading = loading || (data !== undefined && data.range !== range);

  let body: ReactNode;
  if (isLoading) {
    body = (
      <div className="flex flex-col gap-3" aria-busy="true">
        <Skeleton className="h-56 w-full" />
        <Skeleton className="h-5 w-56 max-w-full" />
      </div>
    );
  } else if (!data || isTrendsEmpty(data)) {
    body = <DashboardEmptyState icon={TrendingUp} {...emptyCopy.trends} />;
  } else {
    const { bucket, points } = data;
    const totals = trendTotals(points);
    // Long all-time series are cut to the last 26 weeks on narrow screens; the summary stays all-time (D8).
    const shown = plotPoints(data, narrow);
    const trimmed = shown.length < points.length;
    const activities = formatNumber(totals.activities, language);
    const xp = formatNumber(totals.xpEarned, language);
    const activityWord = totals.activities === 1 ? 'activity' : 'activities';
    const summary =
      range === 'all'
        ? t(`${activities} ${activityWord}, ${xp} XP since you started`, `시작한 이후 활동 ${activities}회, ${xp} XP`)
        : range === '7d'
          ? t(`${activities} ${activityWord}, ${xp} XP in the last 7 days`, `최근 7일 동안 활동 ${activities}회, ${xp} XP`)
          : t(`${activities} ${activityWord}, ${xp} XP in the last 30 days`, `최근 30일 동안 활동 ${activities}회, ${xp} XP`);

    body = (
      <figure className="flex flex-col gap-3">
        {/* The summary below is the text alternative; the plot is hidden from screen readers. */}
        <div aria-hidden="true">
          <Suspense fallback={<Skeleton className="h-56 w-full" />}>
            <TrendsPlot bucket={bucket} points={shown} />
          </Suspense>
        </div>
        <figcaption className="text-sm text-muted-foreground break-keep">
          {summary}
          {trimmed ? (
            <span className="mt-1 block text-xs">
              {t(`Chart shows the last ${NARROW_MAX_WEEKS} weeks`, `그래프는 최근 ${NARROW_MAX_WEEKS}주를 표시합니다`)}
            </span>
          ) : null}
        </figcaption>
      </figure>
    );
  }

  return (
    <Card className="min-w-0 gap-4">
      <CardHeader className="flex flex-wrap items-center justify-between gap-2 pt-5">
        <div className="flex min-w-0 items-center gap-2">
          <CardIconBadge icon={TrendingUp} tone="green" />
          <CardTitle className="font-semibold">{t('Trends', '학습 추이')}</CardTitle>
        </div>
        <ToggleGroup
          type="single"
          variant="outline"
          size="sm"
          value={range}
          onValueChange={(value) => {
            // Radix sends '' when the selected item is clicked again; keep the current range.
            if (value && value !== range) onRangeChange(value as DashboardRange);
          }}
          aria-label={t('Time range', '기간')}
        >
          {RANGES.map((r) => (
            <ToggleGroupItem key={r} value={r} className="px-2.5 text-xs">
              {rangeLabels[r]}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </CardHeader>
      {/* min-h is the loaded body's height (chart h-56 + gap + one-line summary + pb-5),
          so the empty state doesn't make the card jump. */}
      <CardContent className="grid min-h-[280px] pb-5">{isLoading ? body : <FadeIn className="grid">{body}</FadeIn>}</CardContent>
    </Card>
  );
}
