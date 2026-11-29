import { AlertCircle } from "lucide-react";

import { useLanguage } from "../../context/LanguageContext";
import { Alert, AlertDescription } from "./alert";
import { Button } from "./button";
import { cn } from "./utils";

// Shared error banner: a friendly message + Retry. `message` must already be friendly
// (build it with `friendlyLoadError`); this component never renders an Error object.
interface ErrorBannerProps {
  message?: string;
  onRetry?: () => void;
  /** True while the retry request is in flight; disables the button. */
  retrying?: boolean;
  className?: string;
}

function ErrorBanner({ message, onRetry, retrying, className }: ErrorBannerProps) {
  const { t } = useLanguage();
  return (
    <Alert variant="destructive" className={cn("mb-4", className)}>
      <AlertCircle aria-hidden />
      <AlertDescription className="flex flex-wrap items-center justify-between gap-2 text-destructive">
        <p className="min-w-0 break-keep">
          {message ?? t("Something went wrong. Please try again.", "문제가 생겼어요. 다시 시도해 주세요.")}
        </p>
        {onRetry ? (
          <Button type="button" variant="outline" size="sm" onClick={onRetry} disabled={retrying}>
            {t("Try again", "다시 시도")}
          </Button>
        ) : null}
      </AlertDescription>
    </Alert>
  );
}

export { ErrorBanner };
