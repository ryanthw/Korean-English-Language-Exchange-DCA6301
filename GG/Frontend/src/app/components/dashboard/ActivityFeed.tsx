import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Award, Bell, Trophy } from 'lucide-react';
import { toast } from 'sonner';
import { useLanguage } from '../../context/LanguageContext';
import { Button } from '../ui/button';
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '../ui/card';
import { Skeleton } from '../ui/skeleton';
import { FadeIn } from '../motion/FadeIn';
import { PRESS_CLASS } from '../motion/motionPresets';
import { cn } from '../ui/utils';
import { UserAvatar } from '../UserAvatar';
import { TONE } from '../ui/tone';
import { CardIconBadge } from './CardIconBadge';
import { DashboardEmptyState } from './DashboardEmptyState';
import { useEmptyStateCopy } from './emptyStates';
import type { ActivityItem } from './types';
import {
  ACTIVITY_TONE,
  activityRoute,
  activitySentence,
  formatRelativeTime,
  isItemRead,
  isSystemEvent,
  showsPreview,
  unreadIds,
} from './activity';

// Activity feed widget (task 023, D6KELE-50; home-dashboard.md → Integration contract). It never
// fetches: the parent passes the summary's `activity` and the call that marks items read.

const MAX_ITEMS = 20;
// Relative times ("5 minutes ago") are refreshed while the dashboard stays open.
const TICK_MS = 60 * 1000;

interface ActivityFeedProps {
  data?: ActivityItem[];
  loading?: boolean;
  onMarkRead: (ids: number[]) => Promise<void>;
}

export function ActivityFeed({ data, loading, onMarkRead }: ActivityFeedProps) {
  const { t, language } = useLanguage();
  const emptyCopy = useEmptyStateCopy();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), TICK_MS);
    return () => clearInterval(id);
  }, []);

  // Items marked read here dim at once; they un-dim, with a toast, if the call fails (plan D2).
  const [readIds, setReadIds] = useState<ReadonlySet<number>>(new Set());
  const markRead = (ids: number[]) => {
    if (ids.length === 0) return;
    setReadIds((prev) => new Set([...prev, ...ids]));
    onMarkRead(ids).catch(() => {
      toast.error(t("Couldn't mark as read. Try again later.", '읽음으로 표시하지 못했어요. 잠시 후 다시 시도해 주세요.'));
      setReadIds((prev) => {
        const next = new Set(prev);
        for (const id of ids) next.delete(id);
        return next;
      });
    });
  };

  const rows = (data ?? []).slice(0, MAX_ITEMS).flatMap((item) => {
    const sentence = activitySentence(item, t);
    return sentence ? [{ item, sentence }] : []; // unknown types are skipped (D7)
  });
  const unread = unreadIds(rows.map((r) => r.item), readIds);

  let body;
  if (loading) {
    body = (
      <div className="space-y-1">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="flex items-center gap-3 p-2">
            <Skeleton className="h-8 w-8 shrink-0 rounded-full" />
            <div className="min-w-0 flex-1 space-y-2">
              <Skeleton className="h-4 w-56 max-w-full" />
              <Skeleton className="h-3 w-20" />
            </div>
          </div>
        ))}
      </div>
    );
  } else if (rows.length === 0) {
    body = <DashboardEmptyState icon={Bell} {...emptyCopy.activity} />;
  } else {
    body = (
      <ul className="space-y-1">
        {rows.map(({ item, sentence }) => {
          const read = isItemRead(item, readIds);
          const SystemIcon = item.type === 'badge_earned' ? Award : Trophy;
          const tone = TONE[ACTIVITY_TONE[item.type]];
          const time = formatRelativeTime(item.createdAt, now, language);
          return (
            <li key={item.id}>
              <Link
                to={activityRoute(item)}
                onClick={() => {
                  if (!read) markRead([item.id]); // D3: navigates without waiting
                }}
                className={cn('flex items-start gap-3 rounded-lg p-2 hover:bg-muted', PRESS_CLASS, read && 'opacity-60')}
              >
                {/* The corner dot is decoration: the sentence already says what happened. */}
                <span className="relative shrink-0">
                  {isSystemEvent(item.type) ? (
                    <span className={cn('inline-flex h-8 w-8 items-center justify-center rounded-full', tone.soft, tone.text)}>
                      <SystemIcon className="h-4 w-4" aria-hidden />
                    </span>
                  ) : (
                    <UserAvatar
                      seed={item.actor?.id ?? `activity-${item.id}`}
                      name={item.actor?.firstName}
                      profileImage={item.actor?.photo}
                      size="sm"
                    />
                  )}
                  <span className={cn('absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-card', tone.solid)} aria-hidden />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="break-keep break-words text-sm">
                    {sentence.name ? <span className="font-medium">{sentence.name}</span> : null}
                    <span className={sentence.name ? 'text-muted-foreground' : undefined}>{sentence.rest}</span>
                  </p>
                  {showsPreview(item) ? (
                    <p className="truncate text-sm" title={item.preview}>
                      {item.type === 'meeting' ? item.preview : `“${item.preview}”`}
                    </p>
                  ) : null}
                  {time ? <p className="text-xs text-muted-foreground">{time}</p> : null}
                </div>
                {read ? null : (
                  <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-primary">
                    <span className="sr-only">{t('Unread', '읽지 않음')}</span>
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <Card className="gap-4">
      <CardHeader className="items-center pt-5">
        <div className="flex min-w-0 items-center gap-2">
          <CardIconBadge icon={Bell} tone="blue" />
          <CardTitle className="font-semibold">{t('Activity', '활동')}</CardTitle>
        </div>
        {!loading && unread.length > 0 ? (
          <CardAction className="row-span-1 self-center">
            <Button variant="ghost" size="sm" className={`-my-1 ${PRESS_CLASS}`} onClick={() => markRead(unread)}>
              {t('Mark all as read', '모두 읽음으로 표시')}
            </Button>
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent className="pb-5">{loading ? body : <FadeIn>{body}</FadeIn>}</CardContent>
    </Card>
  );
}
