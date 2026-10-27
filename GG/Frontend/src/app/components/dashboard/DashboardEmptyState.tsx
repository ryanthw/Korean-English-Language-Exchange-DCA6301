import { Link } from 'react-router';
import type { LucideIcon } from 'lucide-react';
import { Button } from '../ui/button';

// Shared empty state for dashboard widgets (features/home-dashboard.md → Empty states, D6KELE-18).
// Take the text from useEmptyStateCopy() (emptyStates.ts) instead of retyping it.
// It's at least min-h-40 tall and centers its content in that space. h-full only fills the card
// body if the widget's CardContent has a height (e.g. flex-1); a widget that needs to match its
// data height sets a min-h on its CardContent.
interface DashboardEmptyStateProps {
  icon: LucideIcon;
  message: string;
  actionLabel: string;
  actionTo: string;
}

export function DashboardEmptyState({ icon: Icon, message, actionLabel, actionTo }: DashboardEmptyStateProps) {
  return (
    <div className="flex h-full min-h-40 flex-col items-center justify-center gap-3 py-4 text-center">
      <span className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <Icon className="h-5 w-5" aria-hidden />
      </span>
      <p className="max-w-xs text-sm text-muted-foreground break-keep">{message}</p>
      <Button asChild size="sm">
        <Link to={actionTo}>{actionLabel}</Link>
      </Button>
    </div>
  );
}
