import { useEffect, useState } from 'react';
import { useReducedMotion, type Transition } from 'motion/react';

/**
 * Reduced-motion aware transitions (task 052). With the OS "reduce motion" setting every transition
 * is instant, fades included: AC2 says no element animates. (`MotionConfig reducedMotion="user"`
 * would still fade opacity.) Follows a live OS change.
 */
export function useMotionSafe() {
  const reduced = useReducedMotion() ?? false;
  const transition = (t: Transition): Transition => (reduced ? { duration: 0 } : t);
  return { reduced, transition };
}

/**
 * Returns 0 on the first frames after mount, then `value`, so a CSS transition (progress bars) runs
 * from empty to `value` on load. Two animation frames, so the browser has styled the 0 state before
 * it changes. With reduced motion it returns `value` straight away.
 */
export function useFillOnMount(value: number): number {
  const { reduced } = useMotionSafe();
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    let second = 0;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => setMounted(true));
    });
    return () => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(second);
    };
  }, []);
  return reduced || mounted ? value : 0;
}
