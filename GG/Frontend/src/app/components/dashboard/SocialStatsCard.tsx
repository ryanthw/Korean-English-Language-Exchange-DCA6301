import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { MessageCircle, Users, Video } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { UserAvatar } from '../UserAvatar';
import { Button } from '../ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { Skeleton } from '../ui/skeleton';
import { FadeIn } from '../motion/FadeIn';
import { PRESS_CLASS } from '../motion/motionPresets';
import { CountUp } from '../motion/CountUp';
import { CardIconBadge } from './CardIconBadge';
import { DashboardEmptyState } from './DashboardEmptyState';
import { useEmptyStateCopy } from './emptyStates';
import { formatNumber } from './learningStats';
import { isSocialEmpty } from './socialStats';
import { StatTile } from './StatTile';
import type { SocialStats } from './types';

// Social stats widget (features/home-dashboard.md → Integration contract, D6KELE-46, task 017).

interface SocialStatsCardProps {
  data?: SocialStats;
  loading?: boolean;
}

// Fits a 40 px avatar row; the skeleton and the "no partner yet" hint use the same height.
const PARTNER_ROW = 'min-h-10';
// "Calls & meetings this week" takes three lines in a narrow tile, so every tile (and its
// skeleton) is that tall: no layout jump when the data arrives, in either language.
const TILE_HEIGHT = 'min-h-[112px]';

export function SocialStatsCard({ data, loading }: SocialStatsCardProps) {
  const { t, language } = useLanguage();
  const emptyCopy = useEmptyStateCopy();
  const fmt = (n: number) => formatNumber(n, language);

  let body: ReactNode;
  if (loading) {
    body = (
      <div className="space-y-4">
        <div className="grid grid-cols-3 gap-2">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-[112px]" />
          ))}
        </div>
        <div className="space-y-2">
          <Skeleton className="h-5 w-32" />
          <Skeleton className={`${PARTNER_ROW} w-full`} />
        </div>
      </div>
    );
  } else if (!data || isSocialEmpty(data)) {
    body = <DashboardEmptyState icon={Users} {...emptyCopy.social} />;
  } else {
    const partner = data.mostActivePartner;
    body = (
      <div className="space-y-4">
        <dl className="grid grid-cols-3 gap-2">
          <StatTile icon={Users} tone="blue" label={t('Friends', '친구')} className={TILE_HEIGHT}>
            <CountUp value={data.friends} format={fmt} />
          </StatTile>
          <StatTile icon={MessageCircle} tone="blue" label={t('Messages this week', '이번 주 메시지')} className={TILE_HEIGHT}>
            <CountUp value={data.messagesThisWeek} format={fmt} />
          </StatTile>
          <StatTile icon={Video} tone="blue" label={t('Calls & meetings this week', '이번 주 통화 및 미팅')} className={TILE_HEIGHT}>
            <CountUp value={data.callsAndMeetingsThisWeek} format={fmt} />
          </StatTile>
        </dl>
        <div className="space-y-2">
          <h3 className="text-sm font-medium text-muted-foreground">
            {t('Most active partner', '가장 활발한 파트너')}
          </h3>
          {partner ? (
            <div className={`flex items-center gap-3 ${PARTNER_ROW}`}>
              <UserAvatar seed={partner.id} name={partner.firstName} profileImage={partner.photo} className="shrink-0" />
              <p className="min-w-0 flex-1 truncate text-sm font-medium" title={partner.firstName}>
                {partner.firstName}
              </p>
              <Button asChild size="sm" variant="outline" className={`shrink-0 ${PRESS_CLASS}`}>
                <Link
                  to={`/chat/${partner.id}`}
                  aria-label={t(`Chat with ${partner.firstName}`, `${partner.firstName}님과 채팅`)}
                >
                  <MessageCircle aria-hidden />
                  {t('Chat', '채팅')}
                </Link>
              </Button>
            </div>
          ) : (
            // No partner in the last 30 days: the tiles above still show (AC2), with no avatar.
            <p className={`flex items-center text-sm text-muted-foreground break-keep ${PARTNER_ROW}`}>
              {t(
                'Chat with a friend to see who you talk to most',
                '친구와 채팅하면 가장 많이 대화한 파트너가 표시돼요',
              )}
            </p>
          )}
        </div>
      </div>
    );
  }

  return (
    <Card className="gap-4">
      <CardHeader className="pt-5">
        <div className="flex min-w-0 items-center gap-2">
          <CardIconBadge icon={Users} tone="blue" />
          <CardTitle className="font-semibold">{t('Social stats', '소셜 통계')}</CardTitle>
        </div>
      </CardHeader>
      <CardContent className="pb-5">{loading ? body : <FadeIn>{body}</FadeIn>}</CardContent>
    </Card>
  );
}
