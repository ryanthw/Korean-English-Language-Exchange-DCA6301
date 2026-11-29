import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "./utils";

// Shared empty state: icon + title + optional body + optional next step (ui-spec: loading,
// empty and error states on every data-driven widget; task 056). Icons only, no illustrations.
interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  body?: string;
  /** A next step, e.g. a `<Button asChild><Link …/></Button>`. */
  action?: ReactNode;
  className?: string;
}

function EmptyState({ icon: Icon, title, body, action, className }: EmptyStateProps) {
  return (
    <div
      data-slot="empty-state"
      className={cn("flex flex-col items-center gap-3 px-4 py-10 text-center", className)}
    >
      <div className="inline-flex rounded-full bg-accent p-3 text-accent-foreground">
        <Icon className="size-8" aria-hidden />
      </div>
      <h3 className="text-lg font-semibold text-foreground break-keep">{title}</h3>
      {body ? <p className="max-w-sm text-sm text-muted-foreground break-keep">{body}</p> : null}
      {action ? <div className="mt-1">{action}</div> : null}
    </div>
  );
}

export { EmptyState };
