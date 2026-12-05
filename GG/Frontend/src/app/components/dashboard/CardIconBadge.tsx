import type { LucideIcon } from 'lucide-react';
import { TONE, type Tone } from '../ui/tone';

interface CardIconBadgeProps {
  icon: LucideIcon;
  /** Omit for a neutral badge. */
  tone?: Tone;
}

// Round icon chip before a dashboard CardTitle (task 051). Decoration only: the title is the label.
export function CardIconBadge({ icon: Icon, tone }: CardIconBadgeProps) {
  const colors = tone ? `${TONE[tone].soft} ${TONE[tone].text}` : 'bg-muted text-muted-foreground';
  return (
    <span className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${colors}`} aria-hidden>
      <Icon className="h-4 w-4" />
    </span>
  );
}
