import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router';
import { motion, AnimatePresence } from 'motion/react';
import { Heart, X, Sparkles, RotateCcw, Users } from 'lucide-react';
import { toast } from 'sonner';
import { User } from '../types';
import { useLanguage } from '../context/LanguageContext';
import { useAuth } from '../context/AuthContext';
import { fetchDiscoverUsers } from '@/api/discoverApi';
import { fetchUserInterestNames } from '@/api/matchmakingProfileApi';
import { sendFriendRequest } from '@/api/friendsApi';
import { UserAvatar } from './UserAvatar';
import { Skeleton } from './ui/skeleton';
import { EmptyState } from './ui/empty-state';
import { ErrorBanner } from './ui/error-banner';
import { friendlyLoadError } from '@/lib/loadError';

export function Discover() {
  const { t, language } = useLanguage();
  const { userId } = useAuth();
  const [partners, setPartners] = useState<User[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  /** Friend requests that went through during this visit. */
  const [requestsSent, setRequestsSent] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [profileGate, setProfileGate] = useState(false);
  const [myInterests, setMyInterests] = useState<Set<string>>(() => new Set());
  const [sendingRequest, setSendingRequest] = useState(false);

  const load = useCallback(async () => {
    if (!userId) {
      setPartners([]);
      setLoading(false);
      setLoadError(null);
      setProfileGate(false);
      return;
    }
    setLoading(true);
    setLoadError(null);
    setProfileGate(false);
    try {
      const [rows, mine] = await Promise.all([
        fetchDiscoverUsers(userId),
        fetchUserInterestNames(userId).catch(() => [] as string[]),
      ]);
      setMyInterests(new Set(mine));
      setPartners(rows);
      setCurrentIndex(0);
    } catch (e: unknown) {
      // The server's text is English and can be technical: show our own message, log the detail.
      console.error('discover failed:', e);
      const err = e as Error & { code?: string };
      if (err.code === 'PROFILE_INCOMPLETE') {
        setProfileGate(true);
      } else {
        setLoadError(friendlyLoadError(e, t, t("We couldn't load your partners.", '파트너를 불러오지 못했어요.')));
      }
      setPartners([]);
    } finally {
      setLoading(false);
    }
  }, [userId, t]);

  useEffect(() => {
    load();
  }, [load]);

  const currentPartner = partners[currentIndex];

  /** A learner-facing message for a failed friend request (the server's own text is English). */
  const friendRequestError = (e: unknown) => {
    const err = e as { response?: { status?: number; data?: { code?: string } } };
    const status = err.response?.status;
    const code = err.response?.data?.code;
    if (!err.response) {
      return t("Can't reach the server. Check your connection and try again.", '서버에 연결할 수 없어요. 인터넷 연결을 확인하고 다시 시도해 주세요.');
    }
    if (code === 'PROFILE_INCOMPLETE') {
      return t('Complete your profile before sending friend requests.', '친구 요청을 보내려면 먼저 프로필을 완성하세요.');
    }
    if (status === 429) {
      return t(
        "You can't send this person a request right now. Try again in 24 hours.",
        '지금은 이 사용자에게 요청을 보낼 수 없어요. 24시간 후에 다시 시도해 주세요.'
      );
    }
    if (status === 409) {
      return t(
        "You're already connected with this person or a request is waiting. Check My Partners.",
        '이미 연결되어 있거나 대기 중인 요청이 있어요. 내 파트너에서 확인하세요.'
      );
    }
    return t('Could not send request', '요청을 보내지 못했습니다');
  };

  const levelLabel = (level: User['level']) =>
    level === 'Beginner' ? t('Beginner', '초급')
      : level === 'Advanced' ? t('Advanced', '고급')
        : t('Intermediate', '중급');

  const handleSwipe = async (liked: boolean) => {
    if (!currentPartner) return;
    if (liked) {
      if (userId) {
        setSendingRequest(true);
        try {
          await sendFriendRequest(userId, currentPartner.id);
          setRequestsSent((n) => n + 1);
          toast.success(t('Friend request sent', '친구 요청을 보냈습니다'));
        } catch (e: unknown) {
          console.error('friend request failed:', e);
          toast.error(friendRequestError(e));
        } finally {
          setSendingRequest(false);
        }
      }
    }

    setTimeout(() => {
      if (currentIndex < partners.length - 1) {
        setCurrentIndex((prev) => prev + 1);
      } else {
        setCurrentIndex(partners.length);
      }
    }, 300);
  };

  if (!userId) {
    return (
      <div className="size-full flex items-center justify-center p-6">
        <p className="text-muted-foreground text-center">
          <Link to="/login" className="text-accent-purple font-medium hover:underline">
            {t('Sign in', '로그인')}
          </Link>{' '}
          {t('to discover partners.', '하고 파트너를 찾아보세요.')}
        </p>
      </div>
    );
  }

  if (loading) {
    return (
      <div
        className="size-full flex flex-col items-center justify-center p-6 bg-card"
        role="status"
        aria-busy="true"
        aria-label={t('Loading partners…', '파트너 불러오는 중…')}
      >
        <div className="w-full max-w-md space-y-4">
          <Skeleton className="h-4 w-32 mx-auto" />
          <Skeleton className="h-72 w-full rounded-2xl" />
          <div className="flex gap-2">
            <Skeleton className="h-6 w-16 rounded-full" />
            <Skeleton className="h-6 w-20 rounded-full" />
            <Skeleton className="h-6 w-14 rounded-full" />
          </div>
          <div className="flex justify-center gap-6">
            <Skeleton className="size-14 rounded-full" />
            <Skeleton className="size-14 rounded-full" />
          </div>
        </div>
      </div>
    );
  }

  if (profileGate) {
    const gateTitle = t('Complete your profile to discover partners.', '파트너를 찾으려면 프로필을 완성하세요.');
    return (
      <div className="size-full flex items-center justify-center p-6">
        <div className="max-w-md w-full text-center space-y-4">
          <div className="inline-flex rounded-full bg-accent-purple-soft p-3 mx-auto">
            <Sparkles className="w-8 h-8 text-accent-purple" aria-hidden />
          </div>
          <p className="text-foreground font-semibold text-lg leading-snug">{gateTitle}</p>
          <p className="text-sm text-muted-foreground leading-relaxed">
            {t(
              'Finish creating your profile with languages, level, and interests so we can show you good matches.',
              '언어, 레벨, 관심사를 입력해 프로필을 완성하면 맞는 파트너를 보여 드려요.'
            )}
          </p>
          <div className="pt-1">
            <Link
              to="/edit-profile"
              className="inline-flex items-center justify-center rounded-xl bg-accent-purple text-accent-purple-foreground px-6 py-3 text-sm font-semibold hover:bg-accent-purple/90 shadow-md"
            >
              {t('Complete profile', '프로필 완성하기')}
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (loadError && !partners.length) {
    return (
      <div className="size-full flex items-center justify-center p-6">
        <div className="w-full max-w-md">
          <ErrorBanner message={loadError} onRetry={() => void load()} />
        </div>
      </div>
    );
  }

  if (!currentPartner) {
    return (
      <div className="size-full flex items-center justify-center p-6">
        <EmptyState
          icon={Users}
          title={t('No more partners to show right now.', '지금 보여줄 파트너가 없어요.')}
          action={
            <button
              type="button"
              onClick={() => load()}
              className="text-accent-purple text-sm font-medium hover:underline"
            >
              {t('Refresh', '새로고침')}
            </button>
          }
        />
      </div>
    );
  }

  const sharedInterests = currentPartner.interests.filter((interest) => myInterests.has(interest));

  return (
    <div className="size-full flex flex-col items-center justify-center p-6 bg-card">
      <div className="w-full max-w-md mb-4">
        <p className="text-center text-sm text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <Sparkles className="w-4 h-4 text-accent-purple shrink-0" />
            <span>
              {t(`Requests sent: ${requestsSent}`, `보낸 요청: ${requestsSent}개`)}
            </span>
          </span>
        </p>
      </div>

      <AnimatePresence mode="wait">
        <motion.div
          key={currentPartner.id}
          initial={{ scale: 0.9, opacity: 0, rotateY: -20 }}
          animate={{ scale: 1, opacity: 1, rotateY: 0 }}
          exit={{ scale: 0.9, opacity: 0, rotateY: 20 }}
          transition={{ duration: 0.3 }}
          className="w-full max-w-sm"
        >
          <div className="bg-card rounded-3xl border border-border overflow-hidden shadow-lg">
            <div className="bg-gradient-to-br from-accent-purple to-accent-blue p-5 sm:p-6 text-center">
              <div className="mb-3 flex justify-center">
                <UserAvatar
                  seed={currentPartner.id}
                  name={currentPartner.name}
                  profileImage={currentPartner.profileImage}
                  nativeLanguage={currentPartner.nativeLanguage}
                  size="xl"
                  className="border-4 border-accent-blue-foreground/40 shadow-md"
                />
              </div>
              <h3 className="text-lg font-bold text-accent-blue-foreground mb-0.5">{currentPartner.name}</h3>
              <p className="text-accent-blue-foreground/85 text-xs font-medium mb-0.5">
                {t('Game level', '게임 레벨')}: {currentPartner.gameLevel ?? '—'}
              </p>
              <div className="flex items-center justify-center gap-2 text-accent-blue-foreground/90 text-xs">
                <span>{currentPartner.nativeLanguage}</span>
                <span>↔</span>
                <span>{currentPartner.learningLanguage}</span>
              </div>
            </div>

            <div className="p-4 space-y-3">
              <div>
                <div className="text-xs font-medium text-muted-foreground mb-1 uppercase">{t('Language level', '언어 레벨')}</div>
                <div className="text-sm text-foreground">{levelLabel(currentPartner.level)}</div>
              </div>

              <div>
                <div className="text-xs font-medium text-muted-foreground mb-2">
                  {t('GAME PROFILE', '게임 프로필')}
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  {(currentPartner.topBadges || []).length ? (
                    (currentPartner.topBadges || []).slice(0, 3).map((icon, idx) => (
                      <span
                        key={`${currentPartner.id}-badge-${idx}`}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-accent-gold-soft text-sm"
                        title={t('Top badge', '대표 배지')}
                      >
                        {icon}
                      </span>
                    ))
                  ) : (
                    <span className="text-xs text-muted-foreground">{t('No badges yet', '아직 배지 없음')}</span>
                  )}
                </div>
                <Link
                  to={`/games/profile/${currentPartner.id}`}
                  className="mt-2 inline-flex text-xs font-semibold text-accent-purple hover:text-accent-purple/80"
                >
                  {t('View games profile', '게임 프로필 보기')}
                </Link>
              </div>

              <div>
                <div className="text-xs font-medium text-muted-foreground mb-2 uppercase">{t('Interests', '관심사')}</div>
                <div className="flex flex-wrap gap-2">
                  {currentPartner.interests.length ? (
                    currentPartner.interests.map((interest) => (
                      <span
                        key={interest}
                        className={`px-3 py-1 rounded-full text-xs font-medium ${
                          sharedInterests.includes(interest)
                            ? 'bg-accent-blue-soft text-accent-blue'
                            : 'bg-muted text-foreground'
                        }`}
                      >
                        {interest}
                        {sharedInterests.includes(interest) && ' ✨'}
                      </span>
                    ))
                  ) : (
                    <span className="text-sm text-muted-foreground">—</span>
                  )}
                </div>
              </div>

              <div>
                <div className="text-xs font-medium text-muted-foreground mb-2 uppercase">{t('Bio', '자기소개')}</div>
                <p className="text-sm text-foreground whitespace-pre-wrap">{currentPartner.bio}</p>
              </div>

              {sharedInterests.length > 0 && (
                <div className="bg-info-soft rounded-xl p-3 border border-border">
                  <p className="text-sm text-foreground text-center">
                    ❤️{' '}
                    {language === 'ko'
                      ? `공통 관심사가 ${sharedInterests.length}개 있어요!`
                      : `You have ${sharedInterests.length} shared interest${sharedInterests.length > 1 ? 's' : ''}!`}
                  </p>
                </div>
              )}
            </div>
          </div>
        </motion.div>
      </AnimatePresence>

      <div className="flex items-center gap-6 mt-8">
        <motion.button
          type="button"
          whileHover={{ scale: 1.1 }}
          whileTap={{ scale: 0.9 }}
          onClick={() => {
            if (currentIndex > 0) setCurrentIndex((i) => i - 1);
          }}
          disabled={currentIndex === 0 || sendingRequest}
          aria-label={t('Undo last swipe', '되돌리기')}
          title={t('Undo last swipe', '되돌리기')}
          className="w-12 h-12 rounded-full bg-card border-2 border-border flex items-center justify-center shadow-md hover:border-accent-gold transition-colors disabled:opacity-40"
        >
          <RotateCcw className="w-5 h-5 text-accent-gold" />
        </motion.button>

        <motion.button
          type="button"
          whileHover={{ scale: 1.1 }}
          whileTap={{ scale: 0.9 }}
          onClick={() => void handleSwipe(false)}
          disabled={sendingRequest}
          aria-label={t('Skip', '건너뛰기')}
          title={t('Skip', '건너뛰기')}
          className="w-16 h-16 rounded-full bg-card border-2 border-border flex items-center justify-center shadow-lg hover:border-destructive transition-colors disabled:opacity-60"
        >
          <X className="w-8 h-8 text-muted-foreground" />
        </motion.button>

        <motion.button
          type="button"
          whileHover={{ scale: 1.1 }}
          whileTap={{ scale: 0.9 }}
          onClick={() => void handleSwipe(true)}
          disabled={sendingRequest}
          aria-label={t('Send friend request', '친구 요청 보내기')}
          title={t('Send friend request', '친구 요청 보내기')}
          className="w-16 h-16 rounded-full bg-gradient-to-br from-destructive/70 to-destructive flex items-center justify-center shadow-lg disabled:opacity-60"
        >
          <Heart className="w-8 h-8 text-destructive-foreground fill-destructive-foreground" />
        </motion.button>
      </div>
    </div>
  );
}
