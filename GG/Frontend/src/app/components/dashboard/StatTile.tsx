import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { cn } from '../ui/utils';

// Label/value tile shared by the dashboard stat cards (Learning stats, Social stats; task 017, D1).
// Render it inside a <dl>.

interface StatTileProps {
  icon: LucideIcon;
  label: string;
  note?: string;
  /** E.g. a taller min-h when a label can take three lines; keep the card's skeleton tile equal. */
  className?: string;
  children: ReactNode;
}

// The label comes first in the DOM so screen readers pair it with its value;
// `order-*` keeps the value visually above the label.
// min-h fits a two-line label (narrow screens, Korean); keep it equal to the skeleton tile height.
// A value too long for the tile wraps inside it instead of spilling out.
export function StatTile({ icon: Icon, label, note, className, children }: StatTileProps) {
  return (
    <div className={cn('flex min-h-[100px] min-w-0 flex-col gap-1 rounded-lg bg-muted p-2.5', className)}>
      <Icon className="order-1 h-4 w-4 text-muted-foreground" aria-hidden />
      <dt className="order-3 text-xs leading-tight text-muted-foreground break-keep">{label}</dt>
      <dd className="order-2 text-lg font-semibold leading-tight text-foreground [overflow-wrap:anywhere]">{children}</dd>
      {note ? <dd className="order-4 text-[11px] leading-tight text-muted-foreground break-keep">{note}</dd> : null}
    </div>
  );
}
