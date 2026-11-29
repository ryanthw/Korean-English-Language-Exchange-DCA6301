import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from 'recharts';
import { useLanguage } from '../../context/LanguageContext';
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from '../ui/chart';
import { formatAxisNumber, formatTick, formatTooltipLabel } from './trends';
import type { Trends } from './types';
import { useMotionSafe } from '../motion/useMotionSafe';

// Bars grow on mount (task 052, D1), within the 300 ms feedback limit. Recharts ignores the OS
// reduce-motion setting, so it's switched off explicitly.
const BAR_ANIMATION_MS = 300;

interface TrendsPlotProps {
  bucket: Trends['bucket'];
  points: Trends['points'];
}

// The Recharts plot of TrendsChart. It's in its own module so TrendsChart can lazy-load it and
// Recharts stays out of the main bundle (PR #15 review, plan D7).
// Activities and XP as grouped bars on two Y axes (plan D1): activities on the left, XP on the
// right. Each Y axis line is drawn in its series' color so the axes read without the legend;
// tick text stays muted because the series colors are under 4.5:1 as small text (D6).
// Series use the accent tokens (task 051): activities = learning (green), XP = achievements (gold).
export function TrendsPlot({ bucket, points }: TrendsPlotProps) {
  const { t, language } = useLanguage();
  const { reduced } = useMotionSafe();
  const chartConfig = {
    activities: { label: t('Activities', '활동'), color: 'var(--accent-green)' },
    xpEarned: { label: 'XP', color: 'var(--accent-gold)' },
  } satisfies ChartConfig;

  return (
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
        <Bar yAxisId="activities" dataKey="activities" fill="var(--color-activities)" radius={[3, 3, 0, 0]} maxBarSize={20} isAnimationActive={!reduced} animationDuration={BAR_ANIMATION_MS} />
        <Bar yAxisId="xp" dataKey="xpEarned" fill="var(--color-xpEarned)" radius={[3, 3, 0, 0]} maxBarSize={20} isAnimationActive={!reduced} animationDuration={BAR_ANIMATION_MS} />
      </BarChart>
    </ChartContainer>
  );
}
