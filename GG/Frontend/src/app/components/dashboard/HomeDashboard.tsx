import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { dismissRecommendation } from '@/api/dashboardApi';
import { useLanguage } from '../../context/LanguageContext';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { Label } from '../ui/label';
import { Switch } from '../ui/switch';
import { cn } from '../ui/utils';
import { DashboardErrorBanner } from './DashboardErrorBanner';
import { LearningStatsCard } from './LearningStatsCard';
import { MilestonesCard } from './MilestonesCard';
import { ProfileSummaryCard } from './ProfileSummaryCard';
import { RecommendationsSection } from './RecommendationsSection';
import { SocialStatsCard } from './SocialStatsCard';
import { StreakCard } from './StreakCard';
import { TrendsChart } from './TrendsChart';
import { UpNextCard } from './UpNextCard';
import { useDashboardSummary } from './useDashboardSummary';
import type { DashboardRange, DashboardSummary, Recommendation, Trends } from './types';

// Home Dashboard (features/home-dashboard.md → Frontend structure; tasks 006 and 024).
// The data comes from GET /api/dashboard/summary through useDashboardSummary(range). Widgets
// never fetch: each gets its section, `loading`, and the call for its action.
// Dev only: `?fixture=1` shows the sample data instead (no requests), with switches for the
// empty data and every recommendation card type (plan D3). Production ignores the flag.

// Rows that take the full width at every breakpoint.
const FULL_ROW = 'md:col-span-2 lg:col-span-3';

interface WidgetPlaceholderProps {
  title: string;
  /** The section the widget will receive. Unused by the placeholder. */
  data?: unknown;
  className?: string;
}

function WidgetPlaceholder({ title, className }: WidgetPlaceholderProps) {
  const { t } = useLanguage();
  return (
    <Card className={cn('min-h-40 min-w-0', className)}>
      <CardHeader>
        <CardTitle className="font-semibold">{title}</CardTitle>
      </CardHeader>
      <CardContent>
        <p className="text-sm text-muted-foreground">{t('Coming soon', '준비 중')}</p>
      </CardContent>
    </Card>
  );
}

interface Fixtures {
  full: DashboardSummary;
  empty: DashboardSummary;
  trends: Record<DashboardRange, Trends>;
  allRecommendations: Recommendation[];
}

/**
 * Dev-only sample data behind `?fixture=1` (plan D3). The dynamic import inside the DEV check keeps
 * the fixture out of production builds.
 */
function useDevFixtures(enabled: boolean) {
  const [fixtures, setFixtures] = useState<Fixtures | null>(null);
  const [fixturesLoading, setFixturesLoading] = useState(enabled);
  useEffect(() => {
    if (!enabled) return;
    void import('./dashboardFixture')
      .then((m) => setFixtures({ full: m.dashboardFixture, empty: m.emptyDashboardFixture, trends: m.trendsFixtures, allRecommendations: m.allRecommendationsFixture }))
      .catch((err) => console.error('Dashboard fixture failed to load', err))
      .finally(() => setFixturesLoading(false));
  }, [enabled]);
  return { fixtures, fixturesLoading };
}

export function HomeDashboard() {
  const { t } = useLanguage();
  const [searchParams] = useSearchParams();
  const fixtureMode = import.meta.env.DEV && searchParams.get('fixture') === '1';

  const [range, setRange] = useState<DashboardRange>('30d');
  const live = useDashboardSummary(range, { enabled: !fixtureMode });

  // --- Dev fixture mode (plan D3) ---
  const [showEmpty, setShowEmpty] = useState(false);
  const [showAllCards, setShowAllCards] = useState(false);
  const { fixtures, fixturesLoading } = useDevFixtures(fixtureMode);
  // The fixture for a new range shows after a short delay, so the chart's loading state is visible.
  const [fixtureRangeLoading, setFixtureRangeLoading] = useState(false);
  const rangeTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(rangeTimer.current), []);

  const handleRangeChange = (r: DashboardRange) => {
    setRange(r);
    if (fixtureMode) {
      setFixtureRangeLoading(true);
      window.clearTimeout(rangeTimer.current);
      rangeTimer.current = window.setTimeout(() => setFixtureRangeLoading(false), 600);
    }
  };

  let summary: DashboardSummary | undefined;
  let recommendations: Recommendation[] | undefined;
  let trends: Trends | undefined;
  let loading: boolean;
  let trendsLoading: boolean;
  if (fixtureMode) {
    summary = fixtures ? (showEmpty ? fixtures.empty : fixtures.full) : undefined;
    // Every card type; the empty fixture wins so the empty state stays checkable.
    recommendations = fixtures && showAllCards && !showEmpty ? fixtures.allRecommendations : summary?.recommendations;
    // The empty fixture only has a 30-day series; relabel it so it isn't treated as another range's stale data.
    trends = fixtures ? (showEmpty ? { ...fixtures.empty.trends, range } : fixtures.trends[range]) : undefined;
    loading = fixturesLoading;
    trendsLoading = fixturesLoading || fixtureRangeLoading;
  } else {
    summary = live.data;
    recommendations = summary?.recommendations;
    trends = summary?.trends;
    loading = live.loading;
    // A range change keeps every widget's data; only the chart shows loading until its range arrives (D6).
    trendsLoading = live.loading || (live.refreshing && summary?.trends.range !== range);
  }

  const onDismiss = fixtureMode ? () => Promise.resolve() : dismissRecommendation;
  const onChanged = fixtureMode ? undefined : live.refetch;
  const failed = !fixtureMode && Boolean(live.error);
  const firstName = summary?.profile.firstName?.trim();

  return (
    <div className="mx-auto w-full max-w-6xl p-4 sm:p-6">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="min-w-0 break-words text-2xl font-bold">
          {firstName
            ? t(`Welcome back, ${firstName}`, `다시 오신 것을 환영합니다, ${firstName}님`)
            : t('Welcome back', '다시 오신 것을 환영합니다')}
        </h1>
        {fixtureMode ? (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <div className="flex items-center gap-2">
              <Switch id="dashboard-all-cards-fixture" checked={showAllCards} onCheckedChange={setShowAllCards} />
              <Label htmlFor="dashboard-all-cards-fixture" className="text-sm text-muted-foreground">
                {t('All card types', '모든 카드 유형')}
              </Label>
            </div>
            <div className="flex items-center gap-2">
              <Switch id="dashboard-empty-fixture" checked={showEmpty} onCheckedChange={setShowEmpty} />
              <Label htmlFor="dashboard-empty-fixture" className="text-sm text-muted-foreground">
                {t('Empty data', '빈 데이터')}
              </Label>
            </div>
          </div>
        ) : null}
      </div>

      {failed ? <DashboardErrorBanner onRetry={live.refetch} retrying={live.refreshing} /> : null}

      {/* A failed first load shows only the banner: empty states would be wrong for a returning user (D4). */}
      {failed && !summary ? null : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {/* D6KELE-48. The section hides a dismissed card at once and restores it if the call fails. */}
          <div className={cn('grid min-w-0 grid-cols-[minmax(0,1fr)]', FULL_ROW)}>
            <RecommendationsSection data={recommendations} loading={loading} onDismiss={onDismiss} />
          </div>

          {/* D6KELE-16 */}
          <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] md:col-span-2 lg:col-span-1">
            <ProfileSummaryCard data={summary?.profile} loading={loading} />
          </div>
          {/* StreakCard (D6KELE-11) */}
          <div className="grid min-w-0 grid-cols-[minmax(0,1fr)]">
            <StreakCard data={summary?.streak} loading={loading} />
          </div>
          {/* D6KELE-13. Widgets take no className, so the wrapper gives the grid item min-w-0 (no overflow). */}
          <div className="grid min-w-0 grid-cols-[minmax(0,1fr)]">
            <LearningStatsCard data={summary?.learning} loading={loading} />
          </div>

          {/* D6KELE-45 */}
          <div className={cn('grid min-w-0 grid-cols-[minmax(0,1fr)]', FULL_ROW)}>
            <TrendsChart data={trends} loading={trendsLoading} range={range} onRangeChange={handleRangeChange} />
          </div>

          {/* D6KELE-46 */}
          <div className="grid min-w-0 grid-cols-[minmax(0,1fr)]">
            <SocialStatsCard data={summary?.social} loading={loading} />
          </div>
          <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] lg:col-span-2">
            <MilestonesCard data={summary?.milestones} loading={loading} />
          </div>

          {/* D6KELE-14. After an inline Accept/Decline the summary refetches quietly (D7). */}
          <div className={cn('grid min-w-0 grid-cols-[minmax(0,1fr)]', FULL_ROW)}>
            <UpNextCard data={summary?.upcoming} loading={loading} onChanged={onChanged} />
          </div>

          {/* ActivityFeed (D6KELE-50, PR #27): data, loading, onMarkRead={markActivityRead} once it merges */}
          <WidgetPlaceholder title={t('Activity', '활동')} data={summary?.activity} className={FULL_ROW} />

          {/* QuickLinks (D6KELE-17): no props */}
          <WidgetPlaceholder title={t('Quick links', '바로 가기')} className={FULL_ROW} />
        </div>
      )}
    </div>
  );
}
