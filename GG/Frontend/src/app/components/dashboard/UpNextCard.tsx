import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { CalendarClock, ChevronRight } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { Button } from '../ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { Skeleton } from '../ui/skeleton';
import { FadeIn } from '../motion/FadeIn';
import { PRESS_CLASS } from '../motion/motionPresets';
import { UserAvatar } from '../UserAvatar';
import { CardIconBadge } from './CardIconBadge';
import { NewBadgesDialog } from '../badges/NewBadgesDialog';
import { DashboardEmptyState } from './DashboardEmptyState';
import { useEmptyStateCopy } from './emptyStates';
import type { PendingItem, Upcoming } from './types';
import {
  dayKind,
  formatMeetingDate,
  formatMeetingTime,
  isJoinable,
  isUpNextEmpty,
  pendingItemKey,
  pendingItemRoute,
  pendingRows,
  type PendingCountKey,
} from './upNext';
import { useUpNextActions } from './useUpNextActions';

const MAX_MEETINGS = 5;
// How often the Join button is re-evaluated while the dashboard stays open.
const TICK_MS = 30 * 1000;

interface UpNextCardProps {
  data?: Upcoming;
  loading?: boolean;
  /** Called after an inline Accept/Decline succeeds, so the parent can refetch. */
  onChanged?: () => void;
}

export function UpNextCard({ data, loading, onChanged }: UpNextCardProps) {
  const { t, language } = useLanguage();
  const { act, isBusy, isHandled, newBadges, clearNewBadges } = useUpNextActions(onChanged);
  // Focus lands on the card title when the badge pop-up closes; the Accept row is gone by then.
  const titleRef = useRef<HTMLSpanElement>(null);
  const emptyCopy = useEmptyStateCopy();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), TICK_MS);
    return () => clearInterval(id);
  }, []);

  const countLabel = (key: PendingCountKey, count: number): string => {
    switch (key) {
      case 'friendRequests':
        return t(`Friend requests: ${count}`, `친구 요청: ${count}`);
      case 'challenges':
        return t(`Challenges: ${count}`, `도전: ${count}`);
      case 'teamInvites':
        return t(`Team invites: ${count}`, `팀 초대: ${count}`);
      case 'callInvites':
        return t(`Call invites: ${count}`, `통화 초대: ${count}`);
    }
  };

  const itemText = (item: PendingItem): string => {
    switch (item.type) {
      case 'friendRequest':
        return t('sent you a friend request', '친구 요청을 보냈어요');
      case 'challenge':
        return item.detail
          ? t(`challenged you · ${item.detail}`, `도전을 보냈어요 · ${item.detail}`)
          : t('challenged you', '도전을 보냈어요');
      case 'teamInvite':
        return item.detail
          ? t(`invited you to ${item.detail}`, `${item.detail} 팀에 초대했어요`)
          : t('invited you to a team', '팀에 초대했어요');
    }
  };

  const dayLabel = (startsAt: string): string => {
    const kind = dayKind(startsAt, now);
    if (kind === 'today') return t('Today', '오늘');
    if (kind === 'tomorrow') return t('Tomorrow', '내일');
    return formatMeetingDate(startsAt, language);
  };

  let body: ReactNode;
  if (loading) {
    body = (
      <div className="space-y-4">
        <div className="flex items-center gap-3">
          <Skeleton className="h-8 w-8 shrink-0 rounded-full" />
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-3 w-48 max-w-full" />
          </div>
          <Skeleton className="h-8 w-16 shrink-0" />
        </div>
        <Skeleton className="h-9 w-full" />
        <div className="flex items-center gap-3">
          <Skeleton className="h-8 w-8 shrink-0 rounded-full" />
          <Skeleton className="h-4 flex-1" />
        </div>
      </div>
    );
  } else if (!data || isUpNextEmpty(data)) {
    body = <DashboardEmptyState icon={CalendarClock} {...emptyCopy.upcoming} />;
  } else {
    const meetings = data.meetings.slice(0, MAX_MEETINGS);
    const rows = pendingRows(data.pending);
    // Rows accepted or declined here leave at once; the counts above update on the parent's refetch.
    const items = data.pending.items.filter((item) => !isHandled(item));
    body = (
      <div className="space-y-4">
        {meetings.length > 0 ? (
          <ul className="space-y-1">
            {meetings.map((m) => {
              const joinable = isJoinable(m.startsAt, m.endsAt, now);
              const detail = `${dayLabel(m.startsAt)} · ${formatMeetingTime(m.startsAt, language)}${m.topic ? ` · ${m.topic}` : ''}`;
              const info = (
                <>
                  <UserAvatar seed={m.partner.id} name={m.partner.firstName} profileImage={m.partner.photo} size="sm" className="shrink-0" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium" title={m.partner.firstName}>{m.partner.firstName}</p>
                    <p className="truncate text-xs text-muted-foreground" title={detail}>{detail}</p>
                  </div>
                </>
              );
              return (
                <li key={m.id}>
                  {joinable ? (
                    <div className="flex items-center gap-3 rounded-lg p-2">
                      {info}
                      <Button asChild size="sm" className={`shrink-0 ${PRESS_CLASS}`}>
                        <Link
                          to={`/call/${m.id}`}
                          aria-label={t(`Join call with ${m.partner.firstName}`, `${m.partner.firstName}님과 통화 참여`)}
                        >
                          {t('Join', '참여')}
                        </Link>
                      </Button>
                    </div>
                  ) : (
                    <Link to="/schedule" className={`flex items-center gap-3 rounded-lg p-2 hover:bg-muted ${PRESS_CLASS}`}>
                      {info}
                      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
        ) : null}

        {rows.length > 0 ? (
          <ul className="space-y-1 border-t pt-3">
            {rows.map((r) => {
              const label = countLabel(r.key, r.count);
              return (
                <li key={r.key}>
                  {r.to ? (
                    <Link to={r.to} className={`flex items-center justify-between gap-3 rounded-lg p-2 text-sm hover:bg-muted ${PRESS_CLASS}`}>
                      <span className="min-w-0 break-keep">{label}</span>
                      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                    </Link>
                  ) : (
                    <p className="p-2 text-sm text-muted-foreground">{label}</p>
                  )}
                </li>
              );
            })}
          </ul>
        ) : null}

        {items.length > 0 ? (
          <ul className="space-y-1 border-t pt-3">
            {items.map((item) => (
              <li key={pendingItemKey(item)} className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg p-2">
                <Link to={pendingItemRoute(item.type)} className={`flex min-w-0 flex-1 basis-48 items-center gap-3 rounded-lg ${PRESS_CLASS}`}>
                  <UserAvatar seed={item.from.id} name={item.from.firstName} profileImage={item.from.photo} size="sm" className="shrink-0" />
                  <p className="min-w-0 flex-1 text-sm">
                    <span className="font-medium">{item.from.firstName}</span>{' '}
                    <span className="break-words text-muted-foreground">{itemText(item)}</span>
                  </p>
                </Link>
                <div data-slot="item-actions" className="ml-auto flex shrink-0 items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    className={PRESS_CLASS}
                    disabled={isBusy(item)}
                    aria-busy={isBusy(item)}
                    onClick={() => void act(item, 'decline')}
                    aria-label={t(`Decline request from ${item.from.firstName}`, `${item.from.firstName}님의 요청 거절`)}
                  >
                    {t('Decline', '거절')}
                  </Button>
                  <Button
                    size="sm"
                    className={PRESS_CLASS}
                    disabled={isBusy(item)}
                    aria-busy={isBusy(item)}
                    onClick={() => void act(item, 'accept')}
                    aria-label={t(`Accept request from ${item.from.firstName}`, `${item.from.firstName}님의 요청 수락`)}
                  >
                    {t('Accept', '수락')}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    );
  }

  return (
    <Card className="gap-4">
      <CardHeader className="pt-5">
        <div className="flex min-w-0 items-center gap-2">
          <CardIconBadge icon={CalendarClock} tone="blue" />
          <CardTitle className="font-semibold">
            <span ref={titleRef} tabIndex={-1} className="focus:outline-none">{t('Up next', '다음 일정')}</span>
          </CardTitle>
        </div>
      </CardHeader>
      <CardContent className="pb-5">{loading ? body : <FadeIn>{body}</FadeIn>}</CardContent>
      <NewBadgesDialog
        badges={newBadges}
        open={newBadges.length > 0}
        onOpenChange={(open) => { if (!open) clearNewBadges(); }}
        returnFocusRef={titleRef}
      />
    </Card>
  );
}
