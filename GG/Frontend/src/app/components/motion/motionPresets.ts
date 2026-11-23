// Shared timings and classes for interactive feedback (task 052, D6KELE-88).
// UI feedback stays at or under 300 ms. Movement uses `motion-safe:`, and the colour/shadow
// transitions are switched off with `motion-reduce:transition-none`, so with prefers-reduced-motion
// nothing moves or fades (AC2): hover and press states apply instantly.

/** Seconds, for `motion` transitions. */
export const DURATION_FAST = 0.15;
export const DURATION_BASE = 0.25;
export const EASE_OUT: [number, number, number, number] = [0.22, 1, 0.36, 1];

/** Press feedback for any clickable element (buttons, row links). */
export const PRESS_CLASS = 'transition-all duration-150 motion-reduce:transition-none motion-safe:active:scale-[0.98]';

/** Hover lift + shadow and press, for card-like click targets (quick links, tutor scenario cards). D2. */
export const LIFT_CLASS =
  'transition-all duration-150 motion-reduce:transition-none hover:shadow-md motion-safe:hover:-translate-y-0.5 motion-safe:active:translate-y-0 motion-safe:active:scale-[0.98]';
