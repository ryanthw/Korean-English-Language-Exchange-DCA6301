import { AlertCircle } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { Alert, AlertDescription } from '../ui/alert';
import { Button } from '../ui/button';

// Page-level banner for a failed summary request (features/home-dashboard.md → Empty states,
// D6KELE-18). D6KELE-24 places it above the grid and passes useDashboardSummary's refetch.
interface DashboardErrorBannerProps {
  onRetry: () => void;
  /** True while the retry request is in flight; disables the button. */
  retrying?: boolean;
}

export function DashboardErrorBanner({ onRetry, retrying }: DashboardErrorBannerProps) {
  const { t } = useLanguage();
  return (
    <Alert variant="destructive" className="mb-4">
      <AlertCircle aria-hidden />
      <AlertDescription className="flex flex-wrap items-center justify-between gap-2 text-destructive">
        <p className="min-w-0 break-keep">
          {t("We couldn't load your dashboard.", '대시보드를 불러오지 못했어요.')}
        </p>
        <Button type="button" variant="outline" size="sm" onClick={onRetry} disabled={retrying}>
          {t('Try again', '다시 시도')}
        </Button>
      </AlertDescription>
    </Alert>
  );
}
