/**
 * Visual state of one availability-grid or meeting-modal cell (task 055).
 * Pure helpers so the mapping stays in one place. Every state has a token
 * color AND an icon + label (see `Schedule.tsx`), so no state depends on color alone.
 */
export type ScheduleCellState = 'empty' | 'free' | 'meeting' | 'partner' | 'both' | 'selected';

/** Availability grid: a booked meeting wins over my availability. */
export function gridCellState(mine: boolean, hasMeeting: boolean): ScheduleCellState {
  if (hasMeeting) return 'meeting';
  return mine ? 'free' : 'empty';
}

/** Meeting-scheduling modal: the picked slot wins, then both-free, then one side. */
export function modalCellState(mine: boolean, theirs: boolean, selected: boolean): ScheduleCellState {
  if (selected) return 'selected';
  if (mine && theirs) return 'both';
  if (mine) return 'free';
  if (theirs) return 'partner';
  return 'empty';
}

/** Solid fill + hover + the foreground color for the icon drawn on it. */
export const SCHEDULE_CELL_CLASS: Record<ScheduleCellState, string> = {
  empty: 'bg-muted hover:bg-muted-foreground/20',
  free: 'bg-accent-blue text-accent-blue-foreground hover:bg-accent-blue/90',
  meeting: 'bg-destructive text-destructive-foreground hover:bg-destructive/90',
  partner: 'bg-accent-gold text-accent-gold-foreground hover:bg-accent-gold/90',
  both: 'bg-accent-green text-accent-green-foreground hover:bg-accent-green/90',
  selected:
    'bg-destructive text-destructive-foreground hover:bg-destructive/90 ring-2 ring-foreground ring-offset-1 ring-offset-card ring-inset',
};

/** Ring added to a grid cell that was just opened from a meeting link. */
export const SCHEDULE_CELL_HIGHLIGHT_CLASS = 'ring-2 ring-foreground ring-inset';
