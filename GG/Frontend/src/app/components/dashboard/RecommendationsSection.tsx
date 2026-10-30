import { useState } from 'react';
import { useNavigate } from 'react-router';
import { Calendar, Flame, Gamepad2, Mic, Medal, MessageCircle, Search, Sparkles, Target, X } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { toast } from 'sonner';
import { useLanguage } from '../../context/LanguageContext';
import { Button } from '../ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { Skeleton } from '../ui/skeleton';
import { DashboardEmptyState } from './DashboardEmptyState';
import { useEmptyStateCopy } from './emptyStates';
import { buildCardCopy, visibleRecommendations } from './recommendations';
import type { Recommendation, RecommendationReason } from './types';

interface RecommendationsSectionProps {
  data?: Recommendation[];
  loading?: boolean;
  /** Receives the raw key (e.g. `say-hi:31`); the API layer URL-encodes it. */
  onDismiss: (key: string) => Promise<void>;
}

const ICONS: Record<RecommendationReason, LucideIcon> = {
  meetingSoon: Calendar,
  streakAtRisk: Flame,
  sayHi: MessageCircle,
  tryTutor: Sparkles,
  findPartner: Search,
  badgeClose: Medal,
  weakPronunciation: Mic,
  questActive: Target,
  playGameToday: Gamepad2,
};

// No more columns than cards, so 1 or 2 cards fill the row instead of leaving empty columns (AC3).
const MAX_COLUMNS = 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3';
function cardColumns(count: number): string {
  if (count === 1) return 'grid-cols-1';
  if (count === 2) return 'grid-cols-1 sm:grid-cols-2';
  return MAX_COLUMNS;
}

export function RecommendationsSection({ data, loading, onDismiss }: RecommendationsSectionProps) {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const emptyCopy = useEmptyStateCopy();
  // Dismissed cards disappear at once; one comes back, with a toast, if its dismiss call fails.
  const [hiddenKeys, setHiddenKeys] = useState<ReadonlySet<string>>(new Set());

  const dismiss = (key: string) => {
    setHiddenKeys((prev) => new Set(prev).add(key));
    onDismiss(key).catch(() => {
      toast.error(t("Couldn't dismiss the card. Try again later.", '카드를 닫지 못했어요. 잠시 후 다시 시도해 주세요.'));
      setHiddenKeys((prev) => {
        const next = new Set(prev);
        next.delete(key);
        return next;
      });
    });
  };

  const cards = visibleRecommendations(data, hiddenKeys).flatMap((rec) => {
    const copy = buildCardCopy(rec, t);
    return copy ? [{ rec, copy }] : [];
  });

  let body;
  if (loading) {
    body = (
      <div className={`grid gap-3 ${MAX_COLUMNS}`}>
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-[104px] w-full" />
        ))}
      </div>
    );
  } else if (cards.length === 0) {
    body = <DashboardEmptyState icon={Sparkles} {...emptyCopy.recommendations} />;
  } else {
    body = (
      <ul className={`grid gap-3 ${cardColumns(cards.length)}`}>
        {cards.map(({ rec, copy }) => {
          const Icon = ICONS[rec.reasonKey];
          return (
            <li key={rec.key} className="flex min-w-0 flex-col justify-between gap-3 rounded-lg border bg-background p-3">
              <div className="flex min-w-0 items-start gap-3">
                <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-muted text-primary">
                  <Icon className="h-4 w-4" aria-hidden />
                </span>
                <p className="min-w-0 flex-1 break-words text-sm font-medium text-foreground break-keep">{copy.text}</p>
                <Button
                  variant="ghost"
                  size="icon"
                  className="-mr-1 -mt-1 size-7 shrink-0 text-muted-foreground"
                  aria-label={t(`Dismiss: ${copy.text}`, `닫기: ${copy.text}`)}
                  onClick={() => dismiss(rec.key)}
                >
                  <X className="h-4 w-4" aria-hidden />
                </Button>
              </div>
              <Button size="sm" className="self-start" onClick={() => navigate(rec.action.route)}>
                {copy.buttonLabel}
              </Button>
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <Card className="gap-4">
      <CardHeader className="pt-5">
        <CardTitle className="font-semibold">{t('For you', '추천')}</CardTitle>
      </CardHeader>
      <CardContent className="pb-5">{body}</CardContent>
    </Card>
  );
}
