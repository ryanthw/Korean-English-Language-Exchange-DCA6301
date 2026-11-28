import { Outlet, Link, useLocation, useNavigate } from 'react-router';
import { useCallback, useEffect, useState } from 'react';
import {
  Home,
  Search,
  Gamepad2,
  MessageSquare,
  Calendar,
  Languages,
  Bot,
  GraduationCap,
  LogOut,
  UserCircle,
} from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { useTranslator } from '../context/TranslatorContext';
import { useAIAssistant } from '../context/AIAssistantContext';
import { useAuth } from '../context/AuthContext';
import { AIAssistant } from './AIAssistant';
import { Translator } from './Translator';
import { IncomingCallNotifier } from './IncomingCallNotifier';
import { getFriendRequests } from '@/api/friendsApi';
import { getChatsForUser, getMessages } from '@/api/chatApi';
import { getReceivedPostcards } from '@/api/postcardApi';
import { getMeetingsForUserApi } from '@/api/meetingsApi';
import { getPendingTeamInvites } from '@/api/teamsApi';
import { getChallengesForUser } from '@/api/challengesApi';

export function AppShell() {
  const location = useLocation();
  const navigate = useNavigate();
  const { language, setLanguage, t } = useLanguage();
  const { setIsTranslatorOpen } = useTranslator();
  const { setIsAssistantOpen } = useAIAssistant();
  const { logout, userId } = useAuth();
  const [partnersNotifCount, setPartnersNotifCount] = useState(0);
  const [scheduleNotifCount, setScheduleNotifCount] = useState(0);
  const [gamesNotifCount, setGamesNotifCount] = useState(0);
    const [showLogoutModal, setShowLogoutModal] = useState(false);

  const getSeenMap = useCallback((): Record<string, string> => {
    if (!userId) return {};
    try {
      const raw = window.localStorage.getItem(`chatSeenAt:${userId}`);
      return raw ? (JSON.parse(raw) as Record<string, string>) : {};
    } catch {
      return {};
    }
  }, [userId]);

  const getSeenIdSet = useCallback((key: string): Set<string> => {
    if (!userId) return new Set();
    try {
      const raw = window.localStorage.getItem(`${key}:${userId}`);
      const arr = raw ? (JSON.parse(raw) as string[]) : [];
      return new Set(Array.isArray(arr) ? arr.map(String) : []);
    } catch {
      return new Set();
    }
  }, [userId]);

  const writeSeenIdSet = useCallback((key: string, ids: Iterable<string>) => {
    if (!userId) return;
    try {
      window.localStorage.setItem(`${key}:${userId}`, JSON.stringify([...new Set([...ids].map(String))]));
    } catch {
      // ignore
    }
  }, [userId]);

  const loadNotifications = useCallback(async () => {
    if (!userId) {
      setPartnersNotifCount(0);
      setScheduleNotifCount(0);
      setGamesNotifCount(0);
      return;
    }
    try {
      const [reqs, chats, meetings, teamInvites, challengeRows, receivedPostcards] = await Promise.all([
        getFriendRequests(userId),
        getChatsForUser(userId),
        getMeetingsForUserApi(userId),
        getPendingTeamInvites(userId),
        getChallengesForUser(userId),
        getReceivedPostcards(userId),
      ]);

      const seenMap = getSeenMap();
      const seenMeetingIds = getSeenIdSet('seenMeetingIds');
      const seenGamesIds = getSeenIdSet('seenGamesIds');
      const unreadByChat = await Promise.all(
        chats.map(async (chat) => {
          const rows = await getMessages(Number(chat.id));
          const latest = rows
            .slice()
            .sort(
              (a, b) =>
                new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
            )[0];
          if (!latest) return 0;
          if (Number(latest.senderId) === Number(userId)) return 0;
          const seenAt = seenMap[String(chat.id)];
          if (!seenAt) return 1;
          return new Date(latest.createdAt || 0).getTime() > new Date(seenAt).getTime() ? 1 : 0;
        })
      );

      const unreadChats = unreadByChat.reduce((sum, value) => sum + value, 0);
      const pendingIncomingRequests = reqs.incoming.filter((r) => r.status === 'pending').length;
      const unseenMeetings = meetings.filter((m) => !seenMeetingIds.has(String(m.id))).length;
      const newTeamInvites = teamInvites.filter((i) => !seenGamesIds.has(`invite:${i.id}`)).length;
      const challengeTurnsCount = challengeRows.filter((c) => {
        const isChallenger = Number(c.challengerId) === Number(userId);
        const myTurn =
          c.status === 'pending'
            ? !isChallenger
            : c.status === 'accepted' || c.status === 'in_progress'
              ? isChallenger
                ? c.challengerScore == null
                : c.challengedScore == null
              : false;
        if (!myTurn) return false;
        return !seenGamesIds.has(`challenge:${c.id}`);
      }).length;
      const gameInvitesCount = newTeamInvites + challengeTurnsCount;

      const unreadPostcards = receivedPostcards.filter((p) => !p.readAt).length;
      setPartnersNotifCount(unreadChats + pendingIncomingRequests + unreadPostcards);
      setScheduleNotifCount(unseenMeetings);
      setGamesNotifCount(gameInvitesCount);
    } catch {
      // Keep nav usable even when notification fetch fails.
    }
  }, [getSeenIdSet, getSeenMap, userId]);

  useEffect(() => {
    void loadNotifications();
    const intervalId = window.setInterval(() => {
      void loadNotifications();
    }, 15000);
    return () => window.clearInterval(intervalId);
  }, [loadNotifications]);

  useEffect(() => {
    if (!userId) return;
    if (location.pathname !== '/schedule') return;
    let cancelled = false;
    void (async () => {
      try {
        const meetings = await getMeetingsForUserApi(userId);
        if (cancelled) return;
        writeSeenIdSet('seenMeetingIds', meetings.map((m) => String(m.id)));
        setScheduleNotifCount(0);
      } catch {
        setScheduleNotifCount(0);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [location.pathname, userId, writeSeenIdSet]);

  useEffect(() => {
    if (!userId) return;
    if (!location.pathname.startsWith('/games')) return;
    let cancelled = false;
    void (async () => {
      try {
        const [invites, challenges] = await Promise.all([
          getPendingTeamInvites(userId),
          getChallengesForUser(userId),
        ]);
        if (cancelled) return;
        const ids = [
          ...invites.map((i) => `invite:${i.id}`),
          ...challenges.map((c) => `challenge:${c.id}`),
        ];
        writeSeenIdSet('seenGamesIds', ids);
        setGamesNotifCount(0);
      } catch {
        setGamesNotifCount(0);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [location.pathname, userId, writeSeenIdSet]);

  useEffect(() => {
    if (!userId) return;
    // Only mark a single chat as seen when the user actually opens it.
    // Visiting the friends list shouldn't zero out unread badges for unopened chats.
    if (!location.pathname.startsWith('/chat/')) return;
    const partnerId = location.pathname.split('/chat/')[1]?.split('/')[0];
    if (!partnerId) return;
    let cancelled = false;
    (async () => {
      try {
        const chats = await getChatsForUser(userId);
        const chat = chats.find((c) => {
          const sender = String(c.senderId);
          const receiver = String(c.receiverId);
          return (
            (sender === String(userId) && receiver === partnerId) ||
            (sender === partnerId && receiver === String(userId))
          );
        });
        if (!chat) return;
        const rows = await getMessages(Number(chat.id));
        const latest = rows
          .slice()
          .sort(
            (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
          )[0];
        const raw = window.localStorage.getItem(`chatSeenAt:${userId}`);
        const seenMap = raw ? (JSON.parse(raw) as Record<string, string>) : {};
        seenMap[String(chat.id)] = latest?.createdAt || new Date().toISOString();
        if (!cancelled) {
          window.localStorage.setItem(`chatSeenAt:${userId}`, JSON.stringify(seenMap));
          void loadNotifications();
        }
      } catch {
        // Silent fallback.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [location.pathname, userId, loadNotifications]);

  const navItems = [
    { path: '/home', icon: Home, label: t('Home', '홈'), notifCount: 0 },
    { path: '/discover', icon: Search, label: t('Discover', '발견'), notifCount: 0 },
    { path: '/partners', icon: MessageSquare, label: t('Friends', '친구'), notifCount: partnersNotifCount },
    { path: '/schedule', icon: Calendar, label: t('Calls & meetings', '통화 · 미팅'), notifCount: location.pathname === '/schedule' ? 0 : scheduleNotifCount },
    { path: '/games', icon: Gamepad2, label: t('Games', '게임'), notifCount: location.pathname.startsWith('/games') ? 0 : gamesNotifCount },
    { path: '/tutor', icon: GraduationCap, label: t('AI Tutor', 'AI 튜터'), notifCount: 0 },
  ];

  return (
    <div className="h-full min-h-0 flex flex-col bg-muted/30">
      <header className="shrink-0 border-b border-border bg-card">
        <div className="px-4 sm:px-6 py-3 sm:py-4 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-semibold text-foreground truncate">
              LangMatch <span className="text-accent-blue">언어교환</span>
            </h1>
            <p className="text-xs sm:text-sm text-muted-foreground truncate">
              {t('Find your perfect study partner', '완벽한 스터디 파트너 찾기')}
            </p>
          </div>
          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setIsTranslatorOpen(true)}
              className="p-2 rounded-lg hover:bg-muted transition-colors"
              title={t('Translator', '번역기')}
            >
              <Languages className="w-5 h-5 text-foreground" />
            </button>
            <button
              type="button"
              onClick={() => {
                if (location.pathname === '/view-profile') {
                  navigate('/home');
                } else {
                  navigate('/view-profile');
                }
              }}
              className="p-2 rounded-lg hover:bg-muted transition-colors"
              title={t('My profile', '내 프로필')}
            >
              <UserCircle className="w-5 h-5 text-foreground" />
            </button>
            <button
              type="button"
              onClick={() => setIsAssistantOpen(true)}
              className="p-2 rounded-lg hover:bg-muted transition-colors"
              title={t('AI Assistant', 'AI 도우미')}
            >
              <Bot className="w-5 h-5 text-foreground" />
            </button>
            <button
              type="button"
              onClick={() => setLanguage(language === 'en' ? 'ko' : 'en')}
              className="px-2.5 sm:px-3 py-1.5 rounded-lg bg-accent-blue text-accent-blue-foreground text-xs sm:text-sm font-medium hover:bg-accent-blue/90 transition-colors"
            >
              {language === 'en' ? '한국어' : 'English'}
            </button>
            <button
              type="button"
              onClick={() => setShowLogoutModal(true)}
              className="p-2 rounded-lg hover:bg-muted transition-colors"
              title={t('Log out', '로그아웃')}
            >
              <LogOut className="w-5 h-5 text-foreground" />
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain">
        <Outlet />
      </main>

      <nav className="shrink-0 border-t border-border bg-card pb-[env(safe-area-inset-bottom)]">
        <div className="flex items-center justify-around px-1 sm:px-2 py-2 sm:py-3">
          {navItems.map((item) => {
            const isActive =
              item.path === '/partners'
                ? location.pathname === '/partners' ||
                  location.pathname.startsWith('/chat') ||
                  location.pathname.startsWith('/postcards')
                : item.path === '/home'
                  ? location.pathname === '/home' || location.pathname === '/create-profile'
                  : item.path === '/tutor'
                    ? location.pathname === '/tutor' || location.pathname.startsWith('/tutor/')
                    : location.pathname === item.path;
            const Icon = item.icon;
            return (
              <Link
                key={item.path}
                to={item.path}
                className={`flex flex-col items-center gap-0.5 px-1.5 sm:px-2 py-1.5 rounded-lg transition-colors min-w-0 ${
                  isActive ? 'text-accent-blue' : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <div className="relative">
                  <Icon className="w-5 h-5 shrink-0" />
                  {item.notifCount > 0 ? (
                    <span className="absolute -top-1.5 -right-2 min-w-[1.1rem] h-[1.1rem] px-1 rounded-full bg-destructive text-destructive-foreground text-[10px] leading-[1.1rem] text-center font-semibold">
                      {item.notifCount > 9 ? '9+' : item.notifCount}
                    </span>
                  ) : null}
                </div>
                <span className="text-[10px] sm:text-xs truncate max-w-[4.5rem] sm:max-w-none text-center">
                  {item.label}
                </span>
              </Link>
            );
          })}
        </div>
      </nav>

      <AIAssistant />
      <Translator />
      <IncomingCallNotifier />
      {showLogoutModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-overlay"
          onClick={() => setShowLogoutModal(false)}
        >
          <div
            className="bg-card rounded-2xl border border-border p-6 w-full max-w-sm mx-4 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-semibold text-foreground">{t('Log out?', '로그아웃?')}</h3>
            <p className="text-sm text-muted-foreground">{t('Are you sure you want to log out?', '정말 로그아웃하시겠습니까?')}</p>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => setShowLogoutModal(false)}
                className="flex-1 py-2.5 rounded-lg border border-border text-sm font-medium text-foreground hover:bg-muted/70 transition-colors"
              >
                {t('Cancel', '취소')}
              </button>
              <button
                type="button"
                onClick={async () => {
                  await logout();
                  navigate('/login');
                }}
                className="flex-1 py-2.5 rounded-lg bg-destructive text-destructive-foreground text-sm font-medium hover:bg-destructive/90 transition-colors"
              >
                {t('Log Out', '로그아웃')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function AuthenticatedShell() {
  return <AppShell />;
}
