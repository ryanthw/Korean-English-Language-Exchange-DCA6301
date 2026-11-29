import type { ComponentProps } from 'react';
import { Progress } from '../ui/progress';
import { useFillOnMount } from './useMotionSafe';

/**
 * `Progress` whose bar fills from empty on mount (task 052): level and milestone bars on the
 * dashboard. The fill is the CSS transition in `ui/progress`, which is off with reduced motion.
 * Screen readers get the real value from the first render.
 */
export function AnimatedProgress({ value, ...props }: ComponentProps<typeof Progress>) {
  const shown = useFillOnMount(value ?? 0);
  return <Progress value={value} indicatorValue={shown} {...props} />;
}
