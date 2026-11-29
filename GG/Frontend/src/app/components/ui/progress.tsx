"use client";

import * as React from "react";
import * as ProgressPrimitive from "@radix-ui/react-progress";

import { cn } from "./utils";
import { TONE, type Tone } from "./tone";

function Progress({
  className,
  value,
  indicatorValue,
  tone,
  ...props
}: React.ComponentProps<typeof ProgressPrimitive.Root> & {
  /** Accent family for the track and fill (dashboard, task 051). Defaults to the primary color. */
  tone?: Tone;
  /** What the bar shows, when it differs from `value` (e.g. filling from 0 on mount). Defaults to `value`. */
  indicatorValue?: number;
}) {
  const shown = indicatorValue ?? value ?? 0;
  return (
    <ProgressPrimitive.Root
      data-slot="progress"
      className={cn(
        "relative h-2 w-full overflow-hidden rounded-full",
        tone ? TONE[tone].soft : "bg-primary/20",
        className,
      )}
      value={value}
      {...props}
    >
      <ProgressPrimitive.Indicator
        data-slot="progress-indicator"
        className={cn(
          "h-full w-full flex-1 transition-transform duration-300 ease-out motion-reduce:transition-none",
          tone ? TONE[tone].solid : "bg-primary",
        )}
        style={{ transform: `translateX(-${100 - shown}%)` }}
      />
    </ProgressPrimitive.Root>
  );
}

export { Progress };
