import { useEffect, useRef, useState } from 'react';
import { useLanguage } from '../../context/LanguageContext';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { Label } from '../ui/label';
import { Switch } from '../ui/switch';
import { cn } from '../ui/utils';
import { ActivityFeed } from './ActivityFeed';
import { LearningStatsCard } from './LearningStatsCard';
import { MilestonesCard } from './MilestonesCard';
import { ProfileSummaryCard } from './ProfileSummaryCard';
import { QuickLinks } from './QuickLinks';
import { RecommendationsSection } from './RecommendationsSection';
import { SocialStatsCard } from './SocialStatsCard';
import { StreakCard } from './StreakCard';
import { TrendsChart } from './TrendsChart';
import { UpNextCard } from './UpNextCard';
import type { DashboardRange, DashboardSummary, Recommendation, Trends } from './types';

// Home Dashboard layout (features/home-dashboard.md → Frontend structure, task 006).
// Each slot renders a placeholder until its widget's ticket merges; that ticket swaps in the
// widget with the props listed in the contract. Sample data is used in dev builds only: in
// production the widgets get no data (their empty state) until D6KELE-24 replaces it with
// useDashboardSummary(range).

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

export function HomeDashboard() {
  const { t } = useLanguage();
  // Temporary, dev builds only: the fixture, with a switch to the empty one for checking empty states.
  // It's loaded with a dynamic import inside the DEV check so production builds don't contain it,
  // and production gets undefined, so real users never see sample data (PR #9 review).
  const [showEmpty, setShowEmpty] = useState(false);
  const [showAllCards, setShowAllCards] = useState(false);
  const [fixtures, setFixtures] = useState<{
    full: DashboardSummary;
    empty: DashboardSummary;
    trends: Record<DashboardRange, Trends>;
    allRecommendations: Recommendation[];
  } | null>(null);
  // Widgets show their skeleton (not their empty state) until the dev fixture arrives.
  const [fixturesLoading, setFixturesLoading] = useState<boolean>(import.meta.env.DEV);
  useEffect(() => {
    if (import.meta.env.DEV) {
      void import('./dashboardFixture')
        .then((m) => setFixtures({ full: m.dashboardFixture, empty: m.emptyDashboardFixture, trends: m.trendsFixtures, allRecommendations: m.allRecommendationsFixture }))
        .catch((err) => console.error('Dashboard fixture failed to load', err))
        .finally(() => setFixturesLoading(false));
    }
  }, []);
  const summary = fixtures ? (showEmpty ? fixtures.empty : fixtures.full) : undefined;
  // Dev only: every card type (plan D4). The empty fixture wins so the empty state stays checkable.
  const recommendations = fixtures && showAllCards && !showEmpty ? fixtures.allRecommendations : summary?.recommendations;

  // Trend range (task 011, plan D4). D6KELE-24 replaces this with useDashboardSummary(range).
  // In dev the fixture for the range is shown after a short delay, so the chart's loading state is visible.
  const [range, setRange] = useState<DashboardRange>('30d');
  const [rangeLoading, setRangeLoading] = useState(false);
  const rangeTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(rangeTimer.current), []);
  const handleRangeChange = (r: DashboardRange) => {
    setRange(r);
    if (import.meta.env.DEV) {
      setRangeLoading(true);
      window.clearTimeout(rangeTimer.current);
      rangeTimer.current = window.setTimeout(() => setRangeLoading(false), 600);
    }
  };
  // The empty fixture only has a 30-day series; relabel it so it isn't treated as another range's stale data.
  const trends = fixtures ? (showEmpty ? { ...fixtures.empty.trends, range } : fixtures.trends[range]) : undefined;

  return (
    <div className="mx-auto w-full max-w-6xl p-4 sm:p-6">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        {/* D6KELE-24 adds the user's first name from summary.profile; the fixture's name isn't the user's. */}
        <h1 className="min-w-0 break-words text-2xl font-bold">{t('Welcome back', '다시 오신 것을 환영합니다')}</h1>
        {import.meta.env.DEV ? (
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

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {/* D6KELE-48. D6KELE-24 passes dashboardApi.dismissRecommendation; until then dismissing is local only. */}
        <div className={cn('grid min-w-0 grid-cols-[minmax(0,1fr)]', FULL_ROW)}>
          <RecommendationsSection
            data={recommendations}
            loading={fixturesLoading}
            onDismiss={() => Promise.resolve()}
          />
        </div>

        {/* D6KELE-16 */}
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] md:col-span-2 lg:col-span-1">
          <ProfileSummaryCard data={summary?.profile} loading={fixturesLoading} />
        </div>
        {/* StreakCard (D6KELE-11) */}
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)]">
          <StreakCard data={summary?.streak} loading={fixturesLoading} />
        </div>
        {/* D6KELE-13. Widgets take no className, so the wrapper gives the grid item min-w-0 (no overflow). */}
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)]">
          <LearningStatsCard data={summary?.learning} loading={fixturesLoading} />
        </div>

        {/* D6KELE-45 */}
        <div className={cn('grid min-w-0 grid-cols-[minmax(0,1fr)]', FULL_ROW)}>
          <TrendsChart
            data={trends}
            loading={fixturesLoading || rangeLoading}
            range={range}
            onRangeChange={handleRangeChange}
          />
        </div>

        {/* D6KELE-46 */}
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)]">
          <SocialStatsCard data={summary?.social} loading={fixturesLoading} />
        </div>
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] lg:col-span-2">
          <MilestonesCard data={summary?.milestones} loading={fixturesLoading} />
        </div>

        {/* D6KELE-14. onChanged is wired by D6KELE-51/24 (refetch). */}
        <div className={cn('grid min-w-0 grid-cols-[minmax(0,1fr)]', FULL_ROW)}>
          <UpNextCard data={summary?.upcoming} loading={fixturesLoading} />
        </div>

        {/* D6KELE-50. D6KELE-24 passes dashboardApi.markActivityRead; until then marking read is local only. */}
        <div className={cn('grid min-w-0 grid-cols-[minmax(0,1fr)]', FULL_ROW)}>
          <ActivityFeed data={summary?.activity} loading={fixturesLoading} onMarkRead={() => Promise.resolve()} />
        </div>

        {/* D6KELE-17 */}
        <div className={cn('grid min-w-0 grid-cols-[minmax(0,1fr)]', FULL_ROW)}>
          <QuickLinks />
        </div>
      </div>
    </div>
  );
}
