import type { ReactNode } from 'react';
import { TrendingUp } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from 'recharts';
import { useLanguage } from '../../context/LanguageContext';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from '../ui/chart';
import { Skeleton } from '../ui/skeleton';
import { ToggleGroup, ToggleGroupItem } from '../ui/toggle-group';
import { DashboardEmptyState } from './DashboardEmptyState';
import { useEmptyStateCopy } from './emptyStates';
import { formatNumber } from './learningStats';
import { formatAxisNumber, formatTick, formatTooltipLabel, isTrendsEmpty, trendTotals } from './trends';
import type { DashboardRange, Trends } from './types';

interface TrendsChartProps {
  data?: Trends;
  loading?: boolean;
  range: DashboardRange;
  onRangeChange: (r: DashboardRange) => void;
}

const RANGES: DashboardRange[] = ['7d', '30d', 'all'];

// Activities and XP as grouped bars on two Y axes (task 011, plan D1): activities on the left,
// XP on the right. Each Y axis line is drawn in its series' color so the axes read without the
// legend; tick text stays muted because the series colors are under 4.5:1 as small text (D6).
// Loading replaces only the plot and summary, so the header and range toggle don't move while a
// new range loads (plan D2). The toggle stays usable in the empty state (D3).
export function TrendsChart({ data, loading, range, onRangeChange }: TrendsChartProps) {
  const { t, language } = useLanguage();
  const emptyCopy = useEmptyStateCopy();

  const rangeLabels: Record<DashboardRange, string> = {
    '7d': t('7 days', '7일'),
    '30d': t('30 days', '30일'),
    all: t('All time', '전체'),
  };
  const chartConfig = {
    activities: { label: t('Activities', '활동'), color: 'var(--chart-1)' },
    xpEarned: { label: 'XP', color: 'var(--chart-2)' },
  } satisfies ChartConfig;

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
          <ChartContainer config={chartConfig} className="aspect-auto h-56 w-full">
            <BarChart data={points} margin={{ top: 4, right: 0, bottom: 0, left: 0 }} barGap={1}>
              <CartesianGrid vertical={false} />
              <XAxis
                dataKey="date"
                tickLine={false}
                axisLine={false}
                tickMargin={6}
                minTickGap={12}
                interval="preserveStartEnd"
                tickFormatter={(date: string) => formatTick(date, bucket, language)}
              />
              <YAxis
                yAxisId="activities"
                width={28}
                allowDecimals={false}
                tickLine={false}
                axisLine={{ stroke: 'var(--color-activities)', strokeWidth: 3 }}
                tickCount={4}
                tickFormatter={(n: number) => formatAxisNumber(n, language)}
              />
              <YAxis
                yAxisId="xp"
                orientation="right"
                width={36}
                allowDecimals={false}
                tickLine={false}
                axisLine={{ stroke: 'var(--color-xpEarned)', strokeWidth: 3 }}
                tickCount={4}
                tickFormatter={(n: number) => formatAxisNumber(n, language)}
              />
              <ChartTooltip
                content={
                  <ChartTooltipContent
                    labelFormatter={(date) => formatTooltipLabel(String(date), bucket, t, language)}
                  />
                }
              />
              <ChartLegend content={<ChartLegendContent />} />
              <Bar yAxisId="activities" dataKey="activities" fill="var(--color-activities)" radius={[3, 3, 0, 0]} maxBarSize={20} />
              <Bar yAxisId="xp" dataKey="xpEarned" fill="var(--color-xpEarned)" radius={[3, 3, 0, 0]} maxBarSize={20} />
            </BarChart>
          </ChartContainer>
        </div>
        <figcaption className="text-sm text-muted-foreground break-keep">{summary}</figcaption>
      </figure>
    );
  }

  return (
    <Card className="min-w-0 gap-4">
      <CardHeader className="flex flex-wrap items-center justify-between gap-2 pt-5">
        <CardTitle className="font-semibold">{t('Trends', '학습 추이')}</CardTitle>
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
      <CardContent className="grid min-h-[280px] pb-5">{body}</CardContent>
    </Card>
  );
}
