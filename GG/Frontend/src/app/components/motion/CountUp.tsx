import { useLayoutEffect, useRef } from 'react';
import { animate } from 'motion/react';
import { EASE_OUT } from './motionPresets';
import { useMotionSafe } from './useMotionSafe';

const COUNT_DURATION = 0.3;

interface CountUpProps {
  value: number;
  /** Formats a whole number for display, e.g. `(n) => formatNumber(n, language)`. */
  format: (n: number) => string;
}

/**
 * A number that counts up from 0 once, when it mounts (task 052). A dashboard widget mounts its
 * loaded body only after the first load, so refetches show the new value without counting.
 *
 * The digits are written straight to the DOM from `animate()` (no React state per frame) and are
 * hidden from screen readers, which read only the final value from the sr-only copy.
 */
export function CountUp({ value, format }: CountUpProps) {
  const ref = useRef<HTMLSpanElement>(null);
  const done = useRef(false);
  const { reduced } = useMotionSafe();
  const text = format(value);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (done.current || reduced || value <= 0) {
      done.current = true;
      el.textContent = text;
      return;
    }
    el.textContent = format(0);
    const controls = animate(0, value, {
      duration: COUNT_DURATION,
      ease: EASE_OUT,
      onUpdate: (v) => {
        el.textContent = format(Math.round(v));
      },
      onComplete: () => {
        done.current = true;
        el.textContent = text;
      },
    });
    return () => controls.stop();
    // `format` is usually a new function each render; `text` covers its output changing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, text, reduced]);

  return (
    <>
      <span ref={ref} aria-hidden="true" className="tabular-nums" />
      <span className="sr-only">{text}</span>
    </>
  );
}
