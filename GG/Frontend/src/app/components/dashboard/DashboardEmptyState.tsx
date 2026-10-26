import { Link } from 'react-router';
import type { LucideIcon } from 'lucide-react';
import { Button } from '../ui/button';

// Shared empty state for dashboard widgets (features/home-dashboard.md → Empty states).
// Created by D6KELE-13; D6KELE-18 owns the copy and may refine the look.
interface DashboardEmptyStateProps {
  icon: LucideIcon;
  message: string;
  actionLabel: string;
  actionTo: string;
}

export function DashboardEmptyState({ icon: Icon, message, actionLabel, actionTo }: DashboardEmptyStateProps) {
  return (
    <div className="flex flex-col items-center gap-3 py-4 text-center">
      <span className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <Icon className="h-5 w-5" aria-hidden />
      </span>
      <p className="text-sm text-muted-foreground">{message}</p>
      <Button asChild size="sm">
        <Link to={actionTo}>{actionLabel}</Link>
      </Button>
    </div>
  );
}
