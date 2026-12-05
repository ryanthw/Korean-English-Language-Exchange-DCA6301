import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { Home, type LucideIcon, SearchX } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { Button } from '../ui/button';

type StatusCardProps = {
  icon: LucideIcon;
  title: string;
  body: string;
  actions: ReactNode;
  /** Fill the whole screen (root error element) instead of the app shell's content area. */
  fullPage?: boolean;
};

/** Centered message card shared by the not-found and error pages (task 080). */
export function StatusCard({ icon: Icon, title, body, actions, fullPage = false }: StatusCardProps) {
  return (
    <div
      className={`${fullPage ? 'min-h-screen' : 'size-full'} flex overflow-y-auto bg-background p-4 text-foreground sm:p-6`}
    >
      <div role="alert" className="m-auto w-full max-w-sm rounded-2xl border border-border bg-card p-6 text-center shadow-sm">
        <Icon className="mx-auto mb-3 h-10 w-10 text-muted-foreground" strokeWidth={1.5} aria-hidden />
        <h1 className="text-xl font-bold">{title}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{body}</p>
        <div className="mt-5 flex flex-wrap justify-center gap-2">{actions}</div>
      </div>
    </div>
  );
}

export function HomeButton({ variant = 'default' }: { variant?: 'default' | 'outline' }) {
  const { t } = useLanguage();
  return (
    <Button asChild variant={variant}>
      <Link to="/home">
        <Home className="h-4 w-4" aria-hidden />
        {t('Go to Home', '홈으로 가기')}
      </Link>
    </Button>
  );
}

/** Unknown URL inside the signed-in app (`path: '*'`, task 080, D6KELE-83). */
export function NotFound({ fullPage = false }: { fullPage?: boolean }) {
  const { t } = useLanguage();
  return (
    <StatusCard
      icon={SearchX}
      fullPage={fullPage}
      title={t('Page not found', '페이지를 찾을 수 없어요')}
      body={t("The page you're looking for doesn't exist or has moved.", '찾으시는 페이지가 없거나 이동되었어요.')}
      actions={<HomeButton />}
    />
  );
}
