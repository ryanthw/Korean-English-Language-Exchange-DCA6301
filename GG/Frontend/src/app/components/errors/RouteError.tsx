import { useEffect } from 'react';
import { useRouteError } from 'react-router';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { Button } from '../ui/button';
import { HomeButton, NotFound, StatusCard } from './NotFound';
import { routeErrorKind } from './routeErrorKind';

/**
 * errorElement for the router (task 080, D6KELE-83): replaces React Router's developer screen.
 * In the signed-in shell it fills the content area (header and nav stay); on the root route it is
 * the full-page last resort (plan D2). Details go to the console only (plan D3).
 */
export function RouteError({ fullPage = false }: { fullPage?: boolean }) {
  const error = useRouteError();
  const { t } = useLanguage();
  const kind = routeErrorKind(error);

  useEffect(() => {
    if (kind === 'error') console.error('Route error:', error);
  }, [error, kind]);

  if (kind === 'not-found') return <NotFound fullPage={fullPage} />;

  return (
    <StatusCard
      icon={AlertTriangle}
      fullPage={fullPage}
      title={t('Something went wrong', '문제가 발생했어요')}
      body={t(
        'Please reload the page. If it keeps happening, go back to Home.',
        '페이지를 새로고침해 주세요. 계속 문제가 생기면 홈으로 돌아가세요.'
      )}
      actions={
        <>
          <Button onClick={() => window.location.reload()}>
            <RotateCcw className="h-4 w-4" aria-hidden />
            {t('Reload', '새로고침')}
          </Button>
          <HomeButton variant="outline" />
        </>
      }
    />
  );
}
