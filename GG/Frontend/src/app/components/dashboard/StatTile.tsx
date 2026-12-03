import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { cn } from '../ui/utils';
import { TONE, type Tone } from '../ui/tone';

// Label/value tile shared by the dashboard stat cards (Learning stats, Social stats; task 017, D1).
// Render it inside a <dl>.

interface StatTileProps {
  icon: LucideIcon;
  label: string;
  note?: string;
  /** Accent family: tints the tile (soft) and the icon (strong). Without it the tile is grey. */
  tone?: Tone;
  /** E.g. a taller min-h when a label can take three lines; keep the card's skeleton tile equal. */
  className?: string;
  children: ReactNode;
}

// The label comes first in the DOM so screen readers pair it with its value;
// `order-*` keeps the value visually above the label.
// min-h fits a two-line label (narrow screens, Korean); keep it equal to the skeleton tile height.
// A value too long for the tile wraps inside it instead of spilling out.
// With a tone, label and note use the full foreground color: muted-foreground on the blue and purple
// soft backgrounds is under 4.5:1 in light mode (docs/design/ui-spec.md → "Color tokens"; check:contrast
// doesn't test muted-foreground on soft).
export function StatTile({ icon: Icon, label, note, tone, className, children }: StatTileProps) {
  const subtle = tone ? 'text-foreground' : 'text-muted-foreground';
  return (
    <div className={cn('flex min-h-[100px] min-w-0 flex-col gap-1 rounded-lg p-2.5', tone ? TONE[tone].soft : 'bg-muted', className)}>
      <Icon className={cn('order-1 h-4 w-4', tone ? TONE[tone].text : 'text-muted-foreground')} aria-hidden />
      <dt className={cn('order-3 text-xs leading-tight break-keep', subtle)}>{label}</dt>
      <dd className="order-2 text-lg font-semibold leading-tight text-foreground [overflow-wrap:anywhere]">{children}</dd>
      {note ? <dd className={cn('order-4 text-[11px] leading-tight break-keep', subtle)}>{note}</dd> : null}
    </div>
  );
}
