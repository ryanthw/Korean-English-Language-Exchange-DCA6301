import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { motion } from 'motion/react';
import { MessageSquare, Swords, Calendar, Loader2, Trophy, Stamp, Users } from 'lucide-react';
import { toast } from 'sonner';
import { useLanguage } from '../context/LanguageContext';
import { useAuth } from '../context/AuthContext';
import {
  acceptFriendRequest,
  getFriendRequests,
  getFriendsList,
  rejectFriendRequest,
  type FriendRequestIncomingRow,
  type FriendRequestOutgoingRow,
  type FriendRow,
} from '@/api/friendsApi';
import { getChatsForUser, getMessages } from '@/api/chatApi';
import { getReceivedPostcards } from '@/api/postcardApi';
import { UserAvatar } from './UserAvatar';
import { Skeleton } from './ui/skeleton';
import { Button } from './ui/button';
import { EmptyState } from './ui/empty-state';
import { ErrorBanner } from './ui/error-banner';
import { friendlyLoadError } from '@/lib/loadError';
import { NewBadgesDialog } from './badges/NewBadgesDialog';
import type { EarnedBadge } from '@/api/friendsApi';

export function MyPartners() {
  const { t } = useLanguage();
  const { userId } = useAuth();
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [friends, setFriends] = useState<FriendRow[]>([]);
  const [incoming, setIncoming] = useState<FriendRequestIncomingRow[]>([]);
  const [outgoing, setOutgoing] = useState<FriendRequestOutgoingRow[]>([]);
  const [actingRequestId, setActingRequestId] = useState<number | null>(null);
  // Badges the accept just earned, shown in a pop-up (task 071).
  const [newBadges, setNewBadges] = useState<EarnedBadge[]>([]);
  // Focus lands here when the badge pop-up closes; the Accept button is gone by then.
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [unreadPartnerIds, setUnreadPartnerIds] = useState<Set<string>>(new Set());
  const [chatIdByPartner, setChatIdByPartner] = useState<Record<string, number>>({});
  const [latestMessageAtByPartner, setLatestMessageAtByPartner] = useState<Record<string, number>>({});
  const [unreadPostcardPartnerIds, setUnreadPostcardPartnerIds] = useState<Set<string>>(new Set());
  const navigate = useNavigate();

  const handleChallenge = (friendId: string) => {
    navigate(`/games?view=challenge&challenged=${friendId}&from=friends`);
  };

  const load = useCallback(async () => {
    if (!userId) {
      setFriends([]);
      setIncoming([]);
      setOutgoing([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError(null);
    try {
      const [friendRows, reqs] = await Promise.all([getFriendsList(userId), getFriendRequests(userId)]);
      setFriends(friendRows);
      setIncoming(reqs.incoming);
      setOutgoing(reqs.outgoing);
    } catch (e) {
      setLoadError(friendlyLoadError(e, t, t("We couldn't load your partners.", '파트너를 불러오지 못했어요.')));
    } finally {
      setLoading(false);
    }
  }, [userId, t]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!userId) {
        setUnreadPartnerIds(new Set());
        setChatIdByPartner({});
        setLatestMessageAtByPartner({});
        return;
      }
      try {
        const chats = await getChatsForUser(userId);
        const raw = window.localStorage.getItem(`chatSeenAt:${userId}`);
        const seenMap = raw ? (JSON.parse(raw) as Record<string, string>) : {};
        const nextUnread = new Set<string>();
        const nextByPartner: Record<string, number> = {};
        const nextLatestByPartner: Record<string, number> = {};
        await Promise.all(
          chats.map(async (chat) => {
            const partnerId =
              Number(chat.senderId) === Number(userId) ? String(chat.receiverId) : String(chat.senderId);
            nextByPartner[partnerId] = Number(chat.id);
            const rows = await getMessages(Number(chat.id));
            const latest = rows
              .slice()
              .sort(
                (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
              )[0];
            if (!latest) return;
            const latestTs = new Date(latest.createdAt || 0).getTime();
            nextLatestByPartner[partnerId] = Math.max(nextLatestByPartner[partnerId] || 0, latestTs);
            if (Number(latest.senderId) === Number(userId)) return;
            const seenAt = seenMap[String(chat.id)];
            const isUnread = !seenAt || latestTs > new Date(seenAt).getTime();
            if (isUnread) nextUnread.add(partnerId);
          })
        );
        if (!cancelled) {
          setUnreadPartnerIds(nextUnread);
          setChatIdByPartner(nextByPartner);
          setLatestMessageAtByPartner(nextLatestByPartner);
        }
      } catch {
        if (!cancelled) {
          setUnreadPartnerIds(new Set());
          setChatIdByPartner({});
          setLatestMessageAtByPartner({});
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [friends, userId]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!userId) {
        setUnreadPostcardPartnerIds(new Set());
        return;
      }
      try {
        const postcards = await getReceivedPostcards(userId);
        const unread = new Set<string>();
        postcards.forEach((p) => {
          if (!p.readAt) unread.add(String(p.senderId));
        });
        if (!cancelled) setUnreadPostcardPartnerIds(unread);
      } catch {
        if (!cancelled) setUnreadPostcardPartnerIds(new Set());
      }
    })();
    return () => { cancelled = true; };
  }, [friends, userId]);

  const markPartnerChatSeen = (partnerId: string) => {
    if (!userId) return;
    const chatId = chatIdByPartner[String(partnerId)];
    if (!chatId) return;
    try {
      const raw = window.localStorage.getItem(`chatSeenAt:${userId}`);
      const seenMap = raw ? (JSON.parse(raw) as Record<string, string>) : {};
      seenMap[String(chatId)] = new Date().toISOString();
      window.localStorage.setItem(`chatSeenAt:${userId}`, JSON.stringify(seenMap));
    } catch {
      // Ignore localStorage failures.
    }
    setUnreadPartnerIds((prev) => {
      const next = new Set(prev);
      next.delete(String(partnerId));
      return next;
    });
  };

  const orderedFriends = useMemo(() => {
    return [...friends].sort((a, b) => {
      const aTs = latestMessageAtByPartner[String(a.id)] || 0;
      const bTs = latestMessageAtByPartner[String(b.id)] || 0;
      if (aTs !== bTs) return bTs - aTs;
      return String(a.firstName || '').localeCompare(String(b.firstName || ''));
    });
  }, [friends, latestMessageAtByPartner]);

  const displayName = (first?: string, last?: string, fallback = 'Partner') =>
    `${first || ''} ${last || ''}`.trim() || fallback;

  const handleAccept = async (requestId: number) => {
    if (!userId) return;
    setActingRequestId(requestId);
    try {
      const res = await acceptFriendRequest(requestId, userId);
      toast.success(t('Request accepted', '요청을 수락했습니다'));
      if (res?.newBadges?.length) setNewBadges(res.newBadges);
      await load();
    } catch {
      toast.error(t('Could not accept request', '요청을 수락하지 못했습니다'));
    } finally {
      setActingRequestId(null);
    }
  };

  const handleReject = async (requestId: number) => {
    if (!userId) return;
    setActingRequestId(requestId);
    try {
      await rejectFriendRequest(requestId, userId);
      toast.success(t('Request declined', '요청을 거절했습니다'));
      await load();
    } catch {
      toast.error(t('Could not decline request', '요청을 거절하지 못했습니다'));
    } finally {
      setActingRequestId(null);
    }
  };

  if (!userId) {
    return (
      <div className="size-full flex items-center justify-center p-6">
        <p className="text-muted-foreground text-center">
          <Link to="/login" className="text-accent-purple font-medium hover:underline">
            {t('Sign in', '로그인')}
          </Link>{' '}
          {t('to manage partners.', '하고 파트너를 관리하세요.')}
        </p>
      </div>
    );
  }

  if (loading) {
    return (
      <div
        className="size-full overflow-y-auto"
        role="status"
        aria-busy="true"
        aria-label={t('Loading partners…', '파트너 불러오는 중…')}
      >
        <div className="max-w-2xl mx-auto p-6 space-y-4">
          <Skeleton className="h-7 w-48" />
          <Skeleton className="h-4 w-28" />
          {[0, 1, 2].map((i) => (
            <div key={i} className="flex items-center gap-3 rounded-2xl border border-border bg-card p-4">
              <Skeleton className="size-12 shrink-0 rounded-full" />
              <div className="min-w-0 flex-1 space-y-2">
                <Skeleton className="h-4 w-40 max-w-full" />
                <Skeleton className="h-3 w-24" />
              </div>
              <Skeleton className="h-8 w-20 shrink-0" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="size-full flex items-center justify-center p-6">
        <div className="w-full max-w-md">
          <ErrorBanner message={loadError} onRetry={() => void load()} />
        </div>
      </div>
    );
  }

  if (friends.length === 0 && incoming.length === 0 && outgoing.length === 0) {
    return (
      <div className="size-full flex items-center justify-center p-6">
        <EmptyState
          icon={Users}
          title={t('No partners yet', '아직 파트너가 없습니다')}
          body={t('Start swiping to find your study buddy!', '스와이프해서 파트너를 찾아보세요!')}
          action={
            <Button asChild>
              <Link to="/discover">{t('Find Partners', '파트너 찾기')}</Link>
            </Button>
          }
        />
      </div>
    );
  }

  return (
    <div className="size-full overflow-y-auto">
      <div className="max-w-2xl mx-auto p-6 space-y-4">
        <div className="mb-6">
          <h2 ref={headingRef} tabIndex={-1} className="text-2xl font-bold text-foreground mb-1 focus:outline-none">
            {t('My Study Partners', '내 파트너')}
          </h2>
          <p className="text-muted-foreground">
            {friends.length === 1
              ? t('1 active friend', '활성 친구 1명')
              : `${friends.length} ${t('active friends', '활성 친구')}`}
          </p>
        </div>

        {incoming.length > 0 && (
          <div className="bg-card rounded-2xl border border-accent-purple/30 p-5">
            <h3 className="font-semibold text-foreground mb-3">
              {t('Incoming Requests', '받은 요청')}
            </h3>
            <div className="space-y-3">
              {incoming.map((req) => (
                <div key={req.id} className="flex items-center justify-between gap-3 rounded-xl border border-border p-3">
                  <div className="min-w-0">
                    <p className="font-medium text-foreground truncate">
                      {displayName(req.requesterFirstName, req.requesterLastName)}
                    </p>
                  </div>
                  <div className="flex gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleReject(req.id)}
                      disabled={actingRequestId === req.id}
                      className="px-3 py-1.5 rounded-lg text-sm bg-muted text-foreground hover:bg-muted/70 disabled:opacity-50"
                    >
                      {t('Decline', '거절')}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleAccept(req.id)}
                      disabled={actingRequestId === req.id}
                      className="px-3 py-1.5 rounded-lg text-sm bg-accent-purple text-accent-purple-foreground hover:bg-accent-purple/90 disabled:opacity-50 inline-flex items-center gap-1"
                    >
                      {actingRequestId === req.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
                      {t('Accept', '수락')}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {orderedFriends.map((friend, index) => (
          <motion.div
            key={friend.id}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: index * 0.1 }}
            className="relative bg-card rounded-2xl border border-border p-6 shadow-sm hover:shadow-md transition-shadow"
          >
            {/* Postcard circle button — top-right corner */}
            <Link
              to={`/postcards?to=${friend.id}`}
              title={t('Send a postcard', '엽서 보내기')}
              className="absolute top-3 right-3 w-9 h-9 rounded-full bg-accent-gold text-accent-gold-foreground flex items-center justify-center hover:bg-accent-gold/90 transition-colors shadow-sm"
            >
              <Stamp className="w-4 h-4" />
              {unreadPostcardPartnerIds.has(String(friend.id)) && (
                <span className="absolute -top-1 -right-1 w-3 h-3 rounded-full bg-destructive border-2 border-card" />
              )}
            </Link>

            <div className="flex items-start gap-4 mb-4">
              <UserAvatar
                seed={friend.id}
                name={displayName(friend.firstName, friend.lastName)}
                profileImage={friend.profileImage}
                nativeLanguage={friend.nativeLanguage}
                size="lg"
              />
              <div className="flex-1">
                <Link
                  to={`/games/profile/${friend.id}`}
                  className="text-lg font-semibold text-foreground mb-1 hover:underline inline-block"
                >
                  {displayName(friend.firstName, friend.lastName)}
                </Link>
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Calendar className="w-3 h-3" />
                  <span>
                    {t('Connected', '연결됨')}
                  </span>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Link
                to={`/chat/${friend.id}`}
                onClick={() => markPartnerChatSeen(String(friend.id))}
                className="bg-accent-blue text-accent-blue-foreground py-3 rounded-xl font-medium hover:bg-accent-blue/90 flex items-center justify-center gap-2 transition-colors relative"
              >
                <MessageSquare className="w-4 h-4" />
                <span>{t('Chat', '채팅')}</span>
                {unreadPartnerIds.has(String(friend.id)) ? (
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full bg-destructive px-2 py-0.5 text-[10px] font-semibold text-destructive-foreground">
                    {t('New', '새로')}
                  </span>
                ) : null}
              </Link>
              <button
                type="button"
                onClick={() => handleChallenge(String(friend.id))}
                className="bg-accent-purple text-accent-purple-foreground py-3 rounded-xl font-medium hover:bg-accent-purple/90 flex items-center justify-center gap-2 transition-colors"
              >
                <Swords className="w-4 h-4" />
                <span>{t('Challenge', '도전')}</span>
              </button>
              <Link
                to={`/games/profile/${friend.id}`}
                className="bg-success text-success-foreground py-3 rounded-xl font-medium hover:bg-success/90 flex items-center justify-center gap-2 transition-colors"
              >
                <Trophy className="w-4 h-4" />
                <span>{t('Games Profile', '게임 프로필')}</span>
              </Link>
            </div>
          </motion.div>
        ))}
      </div>
      <NewBadgesDialog
        badges={newBadges}
        open={newBadges.length > 0}
        onOpenChange={(open) => { if (!open) setNewBadges([]); }}
        returnFocusRef={headingRef}
      />
    </div>
  );
}
