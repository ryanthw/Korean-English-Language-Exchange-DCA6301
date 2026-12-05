import { Link } from 'react-router';
import { useLanguage } from '../../context/LanguageContext';
import { Button } from '../ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { LIFT_CLASS } from '../motion/motionPresets';
import { TONE } from '../ui/tone';
import { QUICK_LINKS } from './quickLinkItems';

// Static links to the main sections (IP US1 AC1, task 020). No data, so no loading or empty state.
// Hover lift + press (task 052, D2).
export function QuickLinks() {
  const { t } = useLanguage();
  const title = t('Quick links', '바로 가기');

  return (
    <Card className="gap-4">
      <CardHeader className="pt-5">
        <CardTitle className="font-semibold">{title}</CardTitle>
      </CardHeader>
      <CardContent>
        <nav aria-label={title}>
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8">
            {QUICK_LINKS.map(({ to, icon: Icon, label, tone }) => (
              <li key={to} className="min-w-0">
                <Button
                  asChild
                  variant="outline"
                  className={`h-full min-h-[72px] w-full flex-col gap-1.5 whitespace-normal px-2 py-3 text-center ${LIFT_CLASS}`}
                >
                  <Link to={to}>
                    <Icon className={`h-5 w-5 ${TONE[tone].text}`} aria-hidden />
                    <span className="leading-tight break-keep">{t(...label)}</span>
                  </Link>
                </Button>
              </li>
            ))}
          </ul>
        </nav>
      </CardContent>
    </Card>
  );
}
