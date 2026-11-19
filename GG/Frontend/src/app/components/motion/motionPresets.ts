// Shared timings and classes for interactive feedback (task 052, D6KELE-88).
// UI feedback stays at or under 300 ms. Movement uses `motion-safe:`, so with
// prefers-reduced-motion nothing moves (colour and shadow changes are not motion).

/** Seconds, for `motion` transitions. */
export const DURATION_FAST = 0.15;
export const DURATION_BASE = 0.25;
export const EASE_OUT: [number, number, number, number] = [0.22, 1, 0.36, 1];

/** Press feedback for any clickable element (buttons, row links). */
export const PRESS_CLASS = 'transition-all duration-150 motion-safe:active:scale-[0.98]';

/** Hover lift + shadow and press, for card-like click targets (quick links, tutor scenario cards). D2. */
export const LIFT_CLASS =
  'transition-all duration-150 hover:shadow-md motion-safe:hover:-translate-y-0.5 motion-safe:active:translate-y-0 motion-safe:active:scale-[0.98]';
