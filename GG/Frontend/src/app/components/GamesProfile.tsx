import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { Gamepad2, Shield, Swords, Trophy, Users } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { fetchUserGameStats, fetchUserAccount } from '@/api/profileApi';
import { getUserBadges, type UserBadgeRow } from '@/api/badgesApi';
import { getChallengesForUser } from '@/api/challengesApi';
import { fetchMyTeam } from '@/api/teamsApi';
import { Skeleton } from './ui/skeleton';
import { ErrorBanner } from './ui/error-banner';
import { friendlyLoadError } from '@/lib/loadError';

export function GamesProfile() {
  const { t } = useLanguage();
  const { userId: authUserId } = useAuth();
  const { userId: routeUserId } = useParams();
  const [searchParams] = useSearchParams();
  const from = searchParams.get('from');
  const back =
    from === 'games'
      ? { to: '/games', label: t('← Back to games', '← 게임으로') }
      : from === 'profile'
        ? { to: '/view-profile', label: t('← Back to profile', '← 프로필로') }
        : { to: '/partners', label: t('← Back to friends', '← 친구 목록') };
  const targetUserId = routeUserId || authUserId || '';
  // Latest `t` for the load effect, so switching language doesn't refetch.
  const tRef = useRef(t);
  tRef.current = t;
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [name, setName] = useState<string>('');
  const [xp, setXp] = useState<number | null>(null);
  const [level, setLevel] = useState<number | null>(null);
  const [xpToNext, setXpToNext] = useState<number | null>(null);
  const [badges, setBadges] = useState<UserBadgeRow[]>([]);
  const [activity, setActivity] = useState<{
    gamesPlayed: number;
    termMatching: number;
    grammarQuiz: number;
    pronunciation: number;
    perfectRounds: number;
  } | null>(null);
  const [challengeSummary, setChallengeSummary] = useState({
    completed: 0,
    pending: 0,
    inProgress: 0,
  });
  const [teamName, setTeamName] = useState<string | null>(null);
  const [teamMembers, setTeamMembers] = useState<number>(0);
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      if (!targetUserId) {
        setLoading(false);
        return;
      }
      setLoading(true);
      setLoadError(null);
      try {
        const [account, stats, userBadges, challenges, team] = await Promise.all([
          fetchUserAccount(targetUserId),
          fetchUserGameStats(targetUserId),
          getUserBadges(targetUserId),
          getChallengesForUser(targetUserId),
          fetchMyTeam(targetUserId),
        ]);
        if (cancelled) return;
        // profileApi returns null instead of throwing, so a null account/stats is a failed load (task 056).
        if (!account || !stats) throw new Error('game profile load failed');

        setName(`${account?.firstName || ''} ${account?.lastName || ''}`.trim());
        setXp(typeof stats?.xp === 'number' ? stats.xp : null);
        setLevel(typeof stats?.level === 'number' ? stats.level : null);
        setXpToNext(typeof stats?.xpToNext === 'number' ? stats.xpToNext : null);
        setBadges(userBadges);
        setActivity(
          stats?.gameActivity
            ? {
                gamesPlayed: stats.gameActivity.gamesPlayed || 0,
                termMatching: stats.gameActivity.termMatching || 0,
                grammarQuiz: stats.gameActivity.grammarQuiz || 0,
                pronunciation: stats.gameActivity.pronunciation || 0,
                perfectRounds: stats.gameActivity.perfectRounds || 0,
              }
            : null
        );
        setChallengeSummary({
          completed: challenges.filter((c) => c.status === 'completed').length,
          pending: challenges.filter((c) => c.status === 'pending').length,
          inProgress: challenges.filter((c) => c.status === 'accepted' || c.status === 'in_progress').length,
        });
        setTeamName(team?.team?.name || null);
        setTeamMembers(team?.team?.members?.length || 0);
      } catch (e) {
        if (!cancelled) {
          setLoadError(friendlyLoadError(e, tRef.current, tRef.current("We couldn't load this game profile.", '게임 프로필을 불러오지 못했어요.')));
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [targetUserId, reloadKey]);

  const progress = useMemo(() => {
    if (xp == null || xpToNext == null || xpToNext <= 0) return 0;
    return Math.min(100, Math.round((xp / xpToNext) * 100));
  }, [xp, xpToNext]);

  if (!targetUserId) {
    return <div className="p-6 text-sm text-muted-foreground">{t('Sign in to view game profile.', '게임 프로필을 보려면 로그인하세요.')}</div>;
  }

  if (loading) {
    return (
      <div
        className="size-full overflow-y-auto bg-muted/30 p-6"
        role="status"
        aria-busy="true"
        aria-label={t('Loading game profile…', '게임 프로필 불러오는 중…')}
      >
        <div className="max-w-2xl mx-auto space-y-4">
          <Skeleton className="h-24 w-full rounded-2xl" />
          <div className="grid grid-cols-2 gap-3">
            <Skeleton className="h-20 rounded-2xl" />
            <Skeleton className="h-20 rounded-2xl" />
          </div>
          <Skeleton className="h-32 w-full rounded-2xl" />
        </div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="size-full flex items-center justify-center p-6">
        <div className="w-full max-w-md">
          <ErrorBanner message={loadError} onRetry={() => setReloadKey((k) => k + 1)} />
        </div>
      </div>
    );
  }

  return (
    <div className="size-full overflow-y-auto bg-muted/30">
      <div className="max-w-2xl mx-auto p-6 space-y-4">
        <Link to={back.to} className="inline-flex items-center gap-1 text-sm font-semibold text-muted-foreground hover:text-foreground">
          {back.label}
        </Link>
        <div className="rounded-2xl bg-card border border-border p-5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs uppercase tracking-wide text-accent-blue font-semibold">
                {t('Games Profile', '게임 프로필')}
              </p>
              <h2 className="text-2xl font-bold text-foreground mt-1">
                {name || t('Player', '플레이어')}
              </h2>
            </div>
            <Gamepad2 className="w-7 h-7 text-accent-blue" />
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
            <span className="inline-flex items-center rounded-full bg-accent-blue-soft text-accent-blue px-3 py-1 font-semibold">
              {t('Level', '레벨')} {level ?? '—'}
            </span>
            <span className="inline-flex items-center rounded-full bg-muted text-foreground px-3 py-1 font-medium">
              XP {xp ?? '—'}{xpToNext != null ? ` / ${xpToNext}` : ''}
            </span>
          </div>
          <div className="mt-3 h-2 bg-muted rounded-full overflow-hidden">
            <div className="h-full bg-accent-blue" style={{ width: `${progress}%` }} />
          </div>
        </div>

        <div className="rounded-2xl bg-card border border-border p-5">
          <div className="flex items-center gap-2 mb-3">
            <Trophy className="w-4 h-4 text-accent-gold" />
            <p className="text-sm font-semibold text-foreground">{t('Badges', '배지')}</p>
          </div>
          {badges.length ? (
            <div className="flex flex-wrap gap-2">
              {badges.map((b) => (
                <span
                  key={`${b.id}-${b.earnedAt || ''}`}
                  className="inline-flex items-center gap-1.5 rounded-full border border-border bg-muted/30 px-3 py-1 text-xs text-foreground"
                >
                  <span>{b.icon || '🏅'}</span>
                  <span>{b.name}</span>
                </span>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">{t('No badges yet.', '아직 배지가 없습니다.')}</p>
          )}
        </div>

        <div className="grid sm:grid-cols-2 gap-4">
          <Link to="/games?view=challenge" className="rounded-2xl bg-card border border-border p-5 block hover:border-accent-orange/40 hover:shadow-sm transition">
            <div className="flex items-center gap-2 mb-3">
              <Swords className="w-4 h-4 text-accent-orange" />
              <p className="text-sm font-semibold text-foreground">{t('Challenges', '대결')}</p>
            </div>
            <div className="space-y-1 text-sm text-foreground">
              <p>{t('Completed', '완료')}: <span className="font-semibold">{challengeSummary.completed}</span></p>
              <p>{t('In progress', '진행 중')}: <span className="font-semibold">{challengeSummary.inProgress}</span></p>
              <p>{t('Pending', '대기')}: <span className="font-semibold">{challengeSummary.pending}</span></p>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">{t('Tap to open challenges in Games.', '탭하여 게임의 대결로 이동하세요.')}</p>
          </Link>

          <Link to="/games?view=teams" className="rounded-2xl bg-card border border-border p-5 block hover:border-accent-blue/40 hover:shadow-sm transition">
            <div className="flex items-center gap-2 mb-3">
              <Users className="w-4 h-4 text-accent-blue" />
              <p className="text-sm font-semibold text-foreground">{t('Team battles', '팀 대결')}</p>
            </div>
            {teamName ? (
              <div className="space-y-1 text-sm text-foreground">
                <p className="font-semibold text-foreground">{teamName}</p>
                <p>{t('Members', '멤버')}: <span className="font-semibold">{teamMembers}</span></p>
                <p className="text-xs text-muted-foreground">{t('Open Games to continue quests and battles.', '게임에서 퀘스트와 팀 대결을 계속하세요.')}</p>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">{t('No active team yet.', '아직 활성 팀이 없습니다.')}</p>
            )}
          </Link>
        </div>

        {activity ? (
          <div className="rounded-2xl bg-card border border-border p-5">
            <div className="flex items-center gap-2 mb-3">
              <Shield className="w-4 h-4 text-accent-green" />
              <p className="text-sm font-semibold text-foreground">{t('Game activity', '게임 활동')}</p>
            </div>
            <div className="grid grid-cols-2 gap-2 text-sm text-foreground">
              <p>{t('Games', '게임')}: <span className="font-semibold">{activity.gamesPlayed}</span></p>
              <p>{t('Perfect', '퍼펙트')}: <span className="font-semibold">{activity.perfectRounds}</span></p>
              <p>{t('Terms', '단어')}: <span className="font-semibold">{activity.termMatching}</span></p>
              <p>{t('Grammar', '문법')}: <span className="font-semibold">{activity.grammarQuiz}</span></p>
              <p className="col-span-2">{t('Pronunciation', '발음')}: <span className="font-semibold">{activity.pronunciation}</span></p>
            </div>
          </div>
        ) : null}

      </div>
    </div>
  );
}
