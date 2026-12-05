import { useState, useEffect, useCallback, useRef } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { motion, AnimatePresence } from 'motion/react';
import {
  Trophy,
  ArrowRight,
  RotateCcw,
  Swords,
  Users,
  Plus,
  Crown,
  Gamepad2,
  BookOpen,
  Loader2,
  FileText,
  Mic,
  Target,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { useLanguage } from '../context/LanguageContext';
import { useAuth } from '../context/AuthContext';
import {
  acceptTeamInvite,
  createTeam,
  declineTeamInvite,
  endTeamMatch,
  fetchMyTeam,
  findTeamMatch,
  getCurrentTeamMatch,
  getPendingTeamInvites,
  leaveTeam,
  sendTeamInvite,
  type TeamInviteRow,
  type TeamRow,
} from '@/api/teamsApi';
import { getTeamVsBoard, getUserQuests, incrementTeamQuestProgress, type QuestUpdate, type TeamVsBoard } from '@/api/questsApi';
import { QuestList } from './games/QuestList';
import { openQuestCount } from './games/questDisplay';
import { getFriendsList, getFriendsLeaderboard, type FriendRow, type LeaderboardResponse } from '@/api/friendsApi';
import {
  acceptChallengeApi,
  createChallengeApi,
  declineChallengeApi,
  deleteChallengeApi,
  getChallengesForUser,
  submitChallengeScoreApi,
  type ChallengeRow,
} from '@/api/challengesApi';
import { fetchUserGameStats, fetchUserProfilePayload, submitGameResult, type GameType, type SubmitGameResultResponse } from '@/api/profileApi';
import { getUserBadges, type UserBadgeRow } from '@/api/badgesApi';
import { Skeleton } from './ui/skeleton';
import { EmptyState } from './ui/empty-state';
import { ErrorBanner } from './ui/error-banner';
import { actionErrorMessage, friendlyLoadError } from '@/lib/loadError';

interface QuizQuestion {
  prompt: string;
  answer: string;
  options: string[];
  hint?: string;
}

type ChallengePartner = {
  id: string;
  name: string;
  level: string;
  avatar: string;
};

function getInviteTeamName(invite: TeamInviteRow, t: (en: string, ko: string) => string) {
  const teamObj = (invite.team ?? invite.Team) as
    | { name?: string; teamName?: string; title?: string }
    | undefined;
  const fromObj = teamObj?.name || teamObj?.teamName || teamObj?.title;
  const fromFlat = (invite as unknown as { teamName?: string; team_title?: string }).teamName
    || (invite as unknown as { teamName?: string; team_title?: string }).team_title;
  return fromObj || fromFlat || `${t('Team', '팀')} #${invite.teamId}`;
}

const termMatchingQuestions: QuizQuestion[] = [
  {
    prompt: '안녕하세요',
    answer: 'Hello',
    options: ['Hello', 'Goodbye', 'Thank you', 'Please']
  },
  {
    prompt: '감사합니다',
    answer: 'Thank you',
    options: ['Sorry', 'Thank you', 'Welcome', 'Excuse me']
  },
  {
    prompt: '사랑해요',
    answer: 'I love you',
    options: ['I love you', 'I like you', 'I miss you', 'I need you']
  },
  {
    prompt: '배고파요',
    answer: 'I\'m hungry',
    options: ['I\'m tired', 'I\'m hungry', 'I\'m thirsty', 'I\'m cold']
  },
  {
    prompt: '물',
    answer: 'Water',
    options: ['Water', 'Fire', 'Earth', 'Air']
  },
  { prompt: '학교', answer: 'School', options: ['School', 'Hospital', 'Station', 'Library'] },
  { prompt: '친구', answer: 'Friend', options: ['Teacher', 'Friend', 'Family', 'Neighbor'] },
  { prompt: '오늘', answer: 'Today', options: ['Yesterday', 'Tomorrow', 'Today', 'Morning'] },
  { prompt: '내일', answer: 'Tomorrow', options: ['Tomorrow', 'Now', 'Tonight', 'Week'] },
  { prompt: '책', answer: 'Book', options: ['Pen', 'Book', 'Notebook', 'Dictionary'] },
  { prompt: '커피', answer: 'Coffee', options: ['Tea', 'Coffee', 'Water', 'Juice'] },
  { prompt: '고양이', answer: 'Cat', options: ['Dog', 'Cat', 'Bird', 'Rabbit'] },
  { prompt: '빨리', answer: 'Quickly', options: ['Slowly', 'Quickly', 'Quietly', 'Brightly'] },
  { prompt: '행복해요', answer: 'I am happy', options: ['I am sad', 'I am happy', 'I am tired', 'I am sick'] },
  { prompt: '왼쪽', answer: 'Left', options: ['Right', 'Center', 'Left', 'Top'] },
  { prompt: '오른쪽', answer: 'Right', options: ['Left', 'Right', 'Front', 'Back'] },
];

const grammarQuizQuestions: QuizQuestion[] = [
  { prompt: '저는 학교___ 가요.', answer: '에', options: ['에', '를', '은', '와'], hint: 'Choose the correct particle.' },
  { prompt: '어제 영화를 ___ 봤어요.', answer: '봤어요', options: ['볼 거예요', '봐요', '봤어요', '봅니다'] },
  { prompt: '한국어가 ___ 어렵지 않아요.', answer: '생각보다', options: ['가장', '아직', '생각보다', '바로'] },
  { prompt: '지금 뭐 ___ 있어요?', answer: '하고', options: ['하다', '하고', '해요', '했어'] },
  { prompt: '오늘은 날씨가 ___ 좋네요.', answer: '정말', options: ['정말', '아직', '혹시', '조금도'] },
  { prompt: '저는 한국어를 ___ 있어요.', answer: '배우고', options: ['배우고', '배우다', '배웠고', '배우면'] },
  { prompt: '친구를 만나___ 카페에 갔어요.', answer: '서', options: ['고', '서', '면', '나'] },
  { prompt: '시간이 없어서 숙제를 못 ___ .', answer: '했어요', options: ['해요', '했어요', '할게요', '하면'] },
  { prompt: '주말마다 운동을 ___ .', answer: '해요', options: ['해요', '했어요', '할 거예요', '하네요'] },
  { prompt: '이 문제는 생각보다 ___ .', answer: '쉬워요', options: ['쉽다', '쉬워요', '쉬웠어요', '쉽고'] },
  { prompt: '배가 아파서 약을 ___ .', answer: '먹었어요', options: ['먹어요', '먹고', '먹었어요', '먹을래요'] },
  { prompt: '지하철을 타___ 회사에 가요.', answer: '고', options: ['고', '서', '면', '다가'] },
];

const pronunciationDrillQuestions: QuizQuestion[] = [
  { prompt: 'Choose the closest sound: "ㅂ" at word start', answer: 'Between B and P', options: ['Between B and P', 'Always P', 'Always B', 'Like F'] },
  { prompt: 'Best Romanization for "안녕"', answer: 'annyeong', options: ['annyeong', 'anyeongh', 'anyoung', 'anniong'] },
  { prompt: 'How is final "ㅅ" usually pronounced in batchim?', answer: 'Like t', options: ['Like s', 'Like d', 'Like t', 'Silent'] },
  { prompt: 'What helps Korean rhythm most?', answer: 'Syllable timing', options: ['Stress timing', 'Syllable timing', 'Random pauses', 'Speaking faster'] },
  { prompt: 'In "감사합니다", stress should be…', answer: 'Even and flowing', options: ['Heavy first syllable', 'Heavy last syllable', 'Even and flowing', 'No pauses at all'] },
  { prompt: 'Which pair is most easily confused by beginners?', answer: 'ㅓ / ㅗ', options: ['ㄱ / ㅋ', 'ㅁ / ㅂ', 'ㅓ / ㅗ', 'ㄴ / ㄷ'] },
  { prompt: 'For clearer Korean vowels, focus on…', answer: 'Mouth shape consistency', options: ['Talking louder', 'Mouth shape consistency', 'Speaking faster', 'Adding English stress'] },
  { prompt: 'Best pacing for beginner pronunciation practice?', answer: 'Slow and steady', options: ['Very fast', 'Random speed', 'Slow and steady', 'Whisper only'] },
  { prompt: 'In final consonants, Korean often reduces sounds to…', answer: 'A small final set', options: ['Full English-like endings', 'A small final set', 'No consonants at all', 'Always voiced endings'] },
  { prompt: 'Most useful feedback loop?', answer: 'Record and compare', options: ['Only read silently', 'Record and compare', 'Skip listening', 'Memorize without speaking'] },
  { prompt: 'Best way to improve intonation quickly?', answer: 'Shadow native audio', options: ['Avoid listening', 'Shadow native audio', 'Only study grammar', 'Speak once a week'] },
  { prompt: 'When unsure about 받침, you should…', answer: 'Check a native sample and repeat', options: ['Ignore it', 'Check a native sample and repeat', 'Replace with English sound', 'Drop final consonants always'] },
];

const termMatchingQuestionsEn: QuizQuestion[] = [
  { prompt: 'Hello', answer: '안녕하세요', options: ['안녕하세요', '안녕히 가세요', '감사합니다', '미안합니다'] },
  { prompt: 'Thank you', answer: '감사합니다', options: ['미안합니다', '감사합니다', '천만에요', '실례합니다'] },
  { prompt: 'I love you', answer: '사랑해요', options: ['사랑해요', '좋아해요', '보고 싶어요', '필요해요'] },
  { prompt: "I'm hungry", answer: '배고파요', options: ['피곤해요', '배고파요', '목말라요', '추워요'] },
  { prompt: 'Water', answer: '물', options: ['물', '불', '땅', '공기'] },
  { prompt: 'School', answer: '학교', options: ['학교', '병원', '역', '도서관'] },
  { prompt: 'Friend', answer: '친구', options: ['선생님', '친구', '가족', '이웃'] },
  { prompt: 'Today', answer: '오늘', options: ['어제', '내일', '오늘', '아침'] },
  { prompt: 'Tomorrow', answer: '내일', options: ['내일', '지금', '오늘 밤', '주'] },
  { prompt: 'Book', answer: '책', options: ['펜', '책', '공책', '사전'] },
  { prompt: 'Coffee', answer: '커피', options: ['차', '커피', '물', '주스'] },
  { prompt: 'Cat', answer: '고양이', options: ['개', '고양이', '새', '토끼'] },
  { prompt: 'Quickly', answer: '빨리', options: ['천천히', '빨리', '조용히', '밝게'] },
  { prompt: 'I am happy', answer: '행복해요', options: ['슬퍼요', '행복해요', '피곤해요', '아파요'] },
  { prompt: 'Left', answer: '왼쪽', options: ['오른쪽', '가운데', '왼쪽', '위'] },
  { prompt: 'Right', answer: '오른쪽', options: ['왼쪽', '오른쪽', '앞', '뒤'] },
];

const grammarQuizQuestionsEn: QuizQuestion[] = [
  { prompt: 'She ___ to school every day.', answer: 'goes', options: ['go', 'goes', 'going', 'gone'], hint: 'Third person singular present.' },
  { prompt: 'I ___ a book yesterday.', answer: 'read', options: ['read', 'readed', 'reading', 'reads'] },
  { prompt: 'They have ___ in this town for ten years.', answer: 'lived', options: ['lived', 'live', 'living', 'lives'] },
  { prompt: 'If it rains tomorrow, we ___ stay home.', answer: 'will', options: ['will', 'would', 'are', 'have'] },
  { prompt: 'There ___ many people at the party.', answer: 'were', options: ['was', 'were', 'is', 'be'] },
  { prompt: 'She is taller ___ her brother.', answer: 'than', options: ['then', 'than', 'as', 'that'] },
  { prompt: 'I look forward ___ seeing you.', answer: 'to', options: ['for', 'to', 'at', 'in'] },
  { prompt: 'He ___ never been to Korea.', answer: 'has', options: ['have', 'has', 'is', 'was'] },
  { prompt: 'The book ___ I read was great.', answer: 'that', options: ['who', 'which', 'that', 'whose'] },
  { prompt: 'Could you ___ me a favor?', answer: 'do', options: ['make', 'do', 'have', 'take'] },
  { prompt: 'I am interested ___ learning English.', answer: 'in', options: ['on', 'at', 'in', 'for'] },
  { prompt: 'She suggested ___ a movie tonight.', answer: 'watching', options: ['to watch', 'watching', 'watch', 'watched'] },
];

const pronunciationDrillQuestionsEn: QuizQuestion[] = [
  { prompt: 'How is "th" in "think" pronounced?', answer: 'Voiceless dental fricative', options: ['Voiced dental fricative', 'Voiceless dental fricative', 'Like t', 'Like d'] },
  { prompt: 'The "ed" in "walked" sounds like…', answer: 't', options: ['ed', 't', 'd', 'id'] },
  { prompt: 'Stress in "photograph" falls on…', answer: 'PHO', options: ['PHO', 'to', 'graph', 'evenly distributed'] },
  { prompt: 'Best practice for English "r" vs Korean "ㄹ"?', answer: 'Curl tongue back, no tap', options: ['Tap once like ㄹ', 'Curl tongue back, no tap', 'Drop the r', 'Roll it'] },
  { prompt: 'Which vowel pair is hardest for Korean speakers?', answer: 'i / ɪ (sheep/ship)', options: ['a / e', 'i / ɪ (sheep/ship)', 'o / u', 'a / o'] },
  { prompt: 'Final consonants in English are usually…', answer: 'Released, not dropped', options: ['Dropped', 'Released, not dropped', 'Always silent', 'Doubled'] },
  { prompt: 'How is "v" in "very" pronounced?', answer: 'Voiced lip-teeth fricative', options: ['Like b', 'Voiced lip-teeth fricative', 'Like w', 'Silent'] },
  { prompt: 'Best way to learn English intonation?', answer: 'Shadow native audio', options: ['Read silently', 'Shadow native audio', 'Avoid listening', 'Speak slower'] },
  { prompt: 'In US English, "schedule" begins with…', answer: 'sk', options: ['sh', 'sk', 'ch', 's'] },
  { prompt: 'The plural "s" in "dogs" sounds like…', answer: 'z', options: ['s', 'z', 'sh', 'silent'] },
  { prompt: 'Most useful feedback for pronunciation?', answer: 'Record and compare to native', options: ['Read in your head', 'Record and compare to native', 'Avoid listening', 'Speak once a week'] },
  { prompt: 'For clearer English vowels, focus on…', answer: 'Length and mouth shape', options: ['Speaking louder', 'Length and mouth shape', 'Speaking faster', 'Adding Korean stress'] },
];

type QuizTarget = 'Korean' | 'English';

const QUESTION_SETS_BY_TARGET: Record<QuizTarget, Record<'vocab' | 'grammar' | 'pronunciation', QuizQuestion[]>> = {
  Korean: {
    vocab: termMatchingQuestions,
    grammar: grammarQuizQuestions,
    pronunciation: pronunciationDrillQuestions,
  },
  English: {
    vocab: termMatchingQuestionsEn,
    grammar: grammarQuizQuestionsEn,
    pronunciation: pronunciationDrillQuestionsEn,
  },
};

function resolveQuizTarget(raw: string | null | undefined): QuizTarget {
  return raw && raw.toLowerCase().includes('english') ? 'English' : 'Korean';
}

const QUIZ_ROUND_SIZE = 5;

function shuffled<T>(arr: T[]): T[] {
  const next = [...arr];
  for (let i = next.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [next[i], next[j]] = [next[j], next[i]];
  }
  return next;
}

function makeRoundQuestions(type: 'vocab' | 'grammar' | 'pronunciation', target: QuizTarget = 'Korean') {
  const all = QUESTION_SETS_BY_TARGET[target][type];
  return shuffled(all).slice(0, Math.min(QUIZ_ROUND_SIZE, all.length));
}

export function Games() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { t } = useLanguage();
  const { userId } = useAuth();
  const [view, setView] = useState<'menu' | 'solo' | 'challenge' | 'teams' | 'quests'>('menu');
  // Quests view (task 076): the quest to highlight (from ?quest=<id>), the open-quest count for the
  // menu card, and the quests the last solo game advanced (results screen).
  const [highlightQuestId, setHighlightQuestId] = useState<number | null>(null);
  const [openQuests, setOpenQuests] = useState<number | null>(null);
  const [questUpdates, setQuestUpdates] = useState<QuestUpdate[]>([]);
  const [gameMode, setGameMode] = useState<'menu' | 'vocab' | 'results'>('menu');
  const [soloGameType, setSoloGameType] = useState<'vocab' | 'grammar' | 'pronunciation'>('vocab');
  const [quizTarget, setQuizTarget] = useState<QuizTarget>('Korean');
  const [roundQuestions, setRoundQuestions] = useState<QuizQuestion[]>(() => makeRoundQuestions('vocab'));
  const [currentQuestion, setCurrentQuestion] = useState(0);
  const [score, setScore] = useState(0);
  const [selectedAnswer, setSelectedAnswer] = useState<string | null>(null);
  const [showFeedback, setShowFeedback] = useState(false);

  const [challenges, setChallenges] = useState<ChallengeRow[]>([]);
  const [challengesLoading, setChallengesLoading] = useState(false);
  const [activeChallengeId, setActiveChallengeId] = useState<string | null>(null);

  const [showChallengeModal, setShowChallengeModal] = useState(false);
  const [challengePartners, setChallengePartners] = useState<ChallengePartner[]>([]);
  const [challengePartnersLoading, setChallengePartnersLoading] = useState(false);
  const [selectedChallengePartnerId, setSelectedChallengePartnerId] = useState<string | null>(null);
  const [selectedChallengeGameType, setSelectedChallengeGameType] = useState<'vocab' | 'grammar' | 'pronunciation'>('vocab');
  const [showTeamModal, setShowTeamModal] = useState(false);
  const [newTeamName, setNewTeamName] = useState('');
  const [apiTeam, setApiTeam] = useState<TeamRow | null>(null);
  const apiTeamRef = useRef<TeamRow | null>(null);
  apiTeamRef.current = apiTeam;
  const [myTeamRole, setMyTeamRole] = useState<string | null>(null);
  const [teamLoading, setTeamLoading] = useState(false);
  // Friendly text per failed page-level load (task 056); each Retry re-runs its loader.
  const [teamError, setTeamError] = useState<string | null>(null);
  // Latest `t` and team for the polled loaders below, so a language switch doesn't refetch them.
  const tRef = useRef(t);
  tRef.current = t;
  const [challengesError, setChallengesError] = useState<string | null>(null);
  const [challengePartnersError, setChallengePartnersError] = useState<string | null>(null);
  const [playerStatsError, setPlayerStatsError] = useState<string | null>(null);
  const [creatingTeam, setCreatingTeam] = useState(false);
  const [teamFriendPool, setTeamFriendPool] = useState<FriendRow[]>([]);
  const [teamFriendPoolLoading, setTeamFriendPoolLoading] = useState(false);
  const [invitingFriendId, setInvitingFriendId] = useState<number | null>(null);
  const [pendingInvitedFriendIds, setPendingInvitedFriendIds] = useState<Set<number>>(new Set());
  const [teamInvites, setTeamInvites] = useState<TeamInviteRow[]>([]);
  const [teamInvitesLoading, setTeamInvitesLoading] = useState(false);
  const [actingTeamInviteId, setActingTeamInviteId] = useState<number | null>(null);
  const [challengeNotifCount, setChallengeNotifCount] = useState(0);
  const [teamNotifCount, setTeamNotifCount] = useState(0);
  const [findingMatch, setFindingMatch] = useState(false);
  const [matchedOpponentTeam, setMatchedOpponentTeam] = useState<TeamRow | null>(null);
  const [teamVsBoard, setTeamVsBoard] = useState<TeamVsBoard | null>(null);
  const [teamVsLoading, setTeamVsLoading] = useState(false);
  const [activeTeamQuestGameType, setActiveTeamQuestGameType] = useState<string | null>(null);
  const [playerStatsLoading, setPlayerStatsLoading] = useState(false);
  const [friendsLeaderboard, setFriendsLeaderboard] = useState<LeaderboardResponse | null>(null);
  const [playerXp, setPlayerXp] = useState<number | null>(null);
  const [playerLevel, setPlayerLevel] = useState<number | null>(null);
  const [playerXpToNext, setPlayerXpToNext] = useState<number | null>(null);
  const [playerBadges, setPlayerBadges] = useState<UserBadgeRow[]>([]);
  const [playerActivity, setPlayerActivity] = useState<{
    gamesPlayed: number;
    termMatching: number;
    grammarQuiz: number;
    pronunciation: number;
    perfectRounds: number;
  } | null>(null);
  const [xpEarned, setXpEarned] = useState<number | null>(null);
  const [newBadges, setNewBadges] = useState<SubmitGameResultResponse['newBadges']>([]);
  const [submittingResult, setSubmittingResult] = useState(false);

  const refreshTeam = useCallback(async () => {
    if (!userId) {
      setApiTeam(null);
      setMyTeamRole(null);
      return;
    }
    setTeamLoading(true);
    setTeamError(null);
    try {
      const res = await fetchMyTeam(userId);
      const next = res?.team ?? null;
      // Keep the same object when a background poll returns identical data, so effects
      // that depend on the team do not refetch and the page does not re-render.
      setApiTeam((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
      setMyTeamRole(res?.myRole ?? null);
    } catch (e) {
      // Keep the team already on screen if a background poll fails; only report when there is none to show,
      // so a failed load never reads as "you have no team".
      if (!apiTeamRef.current) {
        setTeamError(friendlyLoadError(e, tRef.current, tRef.current("We couldn't load your team.", '팀을 불러오지 못했어요.')));
      }
    } finally {
      setTeamLoading(false);
    }
  }, [userId]);

  const loadPlayerGamePanel = useCallback(async () => {
    if (!userId) {
      setPlayerXp(null);
      setPlayerLevel(null);
      setPlayerXpToNext(null);
      setPlayerBadges([]);
      setPlayerActivity(null);
      return;
    }
    setPlayerStatsLoading(true);
    setPlayerStatsError(null);
    try {
      const [stats, badges, leaderboard] = await Promise.all([
        fetchUserGameStats(userId),
        getUserBadges(userId),
        getFriendsLeaderboard(userId),
      ]);
      // profileApi returns null instead of throwing, so a null account/stats is a failed load (task 056).
      if (!stats) throw new Error('stats load failed');
      setPlayerXp(typeof stats?.xp === 'number' ? stats.xp : null);
      setPlayerLevel(typeof stats?.level === 'number' ? stats.level : null);
      setPlayerXpToNext(typeof stats?.xpToNext === 'number' ? stats.xpToNext : null);
      setPlayerBadges(badges);
      setFriendsLeaderboard(leaderboard);
      setPlayerActivity(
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
    } catch (e) {
      setPlayerXp(null);
      setPlayerLevel(null);
      setPlayerXpToNext(null);
      setPlayerBadges([]);
      setPlayerActivity(null);
      setFriendsLeaderboard(null);
      setPlayerStatsError(friendlyLoadError(e, tRef.current, tRef.current("We couldn't load your stats.", '통계를 불러오지 못했어요.')));
    } finally {
      setPlayerStatsLoading(false);
    }
  }, [userId]);

  const refreshQuizTarget = useCallback(async (): Promise<QuizTarget> => {
    if (!userId) return 'Korean';
    const profile = await fetchUserProfilePayload(userId);
    const resolved = resolveQuizTarget(profile?.target_language);
    console.log('[Games] quizTarget resolved:', resolved, 'from target_language:', profile?.target_language);
    setQuizTarget(resolved);
    return resolved;
  }, [userId]);

  useEffect(() => {
    void refreshQuizTarget();
  }, [refreshQuizTarget]);

  useEffect(() => {
    if (view === 'menu') void refreshQuizTarget();
  }, [view, refreshQuizTarget]);

  useEffect(() => {
    if (view === 'teams') refreshTeam();
  }, [view, refreshTeam]);

  useEffect(() => {
    if (view === 'menu') void loadPlayerGamePanel();
  }, [loadPlayerGamePanel, view]);

  useEffect(() => {
    if (view !== 'menu' || !userId) return;
    let cancelled = false;
    void getUserQuests(userId).then((rows) => {
      if (!cancelled) setOpenQuests(rows === null ? null : openQuestCount(rows));
    });
    return () => {
      cancelled = true;
    };
  }, [userId, view]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      void loadPlayerGamePanel();
    }, 8000);
    return () => window.clearInterval(timer);
  }, [loadPlayerGamePanel]);

  useEffect(() => {
    if (view !== 'teams') return;
    const timer = window.setInterval(() => {
      void refreshTeam();
    }, 10000);
    return () => window.clearInterval(timer);
  }, [refreshTeam, view]);

  const [waitingForMatch, setWaitingForMatch] = useState(false);

  const hydrateCurrentMatch = useCallback(async () => {
    if (!userId) return;
    const res = await getCurrentTeamMatch(userId);
    if (!res) return;
    if (res.matched && res.opponent) {
      setMatchedOpponentTeam(res.opponent);
      setWaitingForMatch(false);
    } else {
      setMatchedOpponentTeam((prev) => (prev ? null : prev));
      setWaitingForMatch(Boolean(res.waiting));
    }
  }, [userId]);

  useEffect(() => {
    if (view !== 'teams' || !apiTeam?.id) return;
    void hydrateCurrentMatch();
  }, [view, apiTeam?.id, hydrateCurrentMatch]);

  useEffect(() => {
    if (view !== 'teams' || !apiTeam?.id) return;
    if (!waitingForMatch && matchedOpponentTeam) return;
    const timer = window.setInterval(() => {
      void hydrateCurrentMatch();
    }, 5000);
    return () => window.clearInterval(timer);
  }, [view, apiTeam?.id, waitingForMatch, matchedOpponentTeam, hydrateCurrentMatch]);

  // Depend on the member ids, not the apiTeam object, so a poll that changes nothing does not refetch.
  const hasTeam = Boolean(apiTeam);
  const teamMemberKey = (apiTeam?.members ?? []).map((m) => Number(m.userId)).sort((a, b) => a - b).join(',');

  const loadTeamFriendPool = useCallback(async () => {
    if (!userId || !hasTeam) {
      setTeamFriendPool([]);
      return;
    }
    setTeamFriendPoolLoading(true);
    try {
      const friends = await getFriendsList(userId);
      const memberIds = new Set(teamMemberKey ? teamMemberKey.split(',').map(Number) : []);
      setTeamFriendPool(friends.filter((f) => !memberIds.has(Number(f.id))));
    } catch {
      setTeamFriendPool([]);
    } finally {
      setTeamFriendPoolLoading(false);
    }
  }, [userId, hasTeam, teamMemberKey]);

  useEffect(() => {
    if (view === 'teams') {
      void loadTeamFriendPool();
    }
  }, [view, loadTeamFriendPool]);

  const loadTeamInvites = useCallback(async () => {
    if (!userId) {
      setTeamInvites([]);
      return;
    }
    setTeamInvitesLoading(true);
    try {
      const invites = await getPendingTeamInvites(userId);
      setTeamInvites(invites);
      setTeamNotifCount(invites.length);
    } catch {
      setTeamInvites([]);
      setTeamNotifCount(0);
    } finally {
      setTeamInvitesLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    if (view === 'teams') {
      void loadTeamInvites();
    }
  }, [loadTeamInvites, view]);

  useEffect(() => {
    if (!apiTeam?.id || !matchedOpponentTeam?.id || view !== 'teams') {
      setTeamVsBoard(null);
      return;
    }
    void (async () => {
      setTeamVsLoading(true);
      try {
        const board = await getTeamVsBoard(apiTeam.id, matchedOpponentTeam.id);
        setTeamVsBoard(board);
      } finally {
        setTeamVsLoading(false);
      }
    })();
  }, [apiTeam?.id, matchedOpponentTeam?.id, view]);

  useEffect(() => {
    const requestedView = searchParams.get('view');
    if (requestedView === 'challenge') {
      setView('challenge');
      const preChallenged = searchParams.get('challenged');
      if (preChallenged) {
        setSelectedChallengePartnerId(preChallenged);
        setShowChallengeModal(true);
      }
      return;
    }
    if (requestedView === 'teams') {
      setView('teams');
      return;
    }
    if (requestedView === 'quests') {
      const questId = Number(searchParams.get('quest') || 0);
      setHighlightQuestId(Number.isInteger(questId) && questId > 0 ? questId : null);
      setView('quests');
      return;
    }
    const openBattle = searchParams.get('teamBattle');
    const opponentTeamId = Number(searchParams.get('opponentTeamId') || 0);
    const opponentName = searchParams.get('opponentName') || '';
    if (openBattle !== '1' || !opponentTeamId) return;

    setView('teams');
    setMatchedOpponentTeam({
      id: opponentTeamId,
      name: opponentName || `Team ${opponentTeamId}`,
      members: [],
    });
  }, [searchParams]);

  const loadChallenges = useCallback(async () => {
    if (!userId) {
      setChallenges([]);
      return;
    }
    setChallengesLoading(true);
    setChallengesError(null);
    try {
      const rows = await getChallengesForUser(userId);
      setChallenges(rows);
      const myTurns = rows.filter((c) => {
        const isChallenger = Number(c.challengerId) === Number(userId);
        if (c.status === 'pending') return !isChallenger;
        if (c.status === 'accepted' || c.status === 'in_progress') {
          return isChallenger ? c.challengerScore == null : c.challengedScore == null;
        }
        return false;
      }).length;
      setChallengeNotifCount(myTurns);
    } catch (e) {
      setChallenges([]);
      setChallengeNotifCount(0);
      setChallengesError(friendlyLoadError(e, t, t("We couldn't load your challenges.", '대결을 불러오지 못했어요.')));
    } finally {
      setChallengesLoading(false);
    }
  }, [userId, t]);

  const loadChallengePartners = useCallback(async () => {
    if (!userId) {
      setChallengePartners([]);
      setChallengePartnersLoading(false);
      return;
    }
    setChallengePartnersLoading(true);
    setChallengePartnersError(null);
    try {
      const rows = await getFriendsList(userId);
      const mapped = rows.map(friendRowToChallengePartner);
      setChallengePartners(mapped);
      setSelectedChallengePartnerId((prev) => prev ?? mapped[0]?.id ?? null);
    } catch (e) {
      setChallengePartners([]);
      setSelectedChallengePartnerId(null);
      setChallengePartnersError(friendlyLoadError(e, t, t("We couldn't load your partners.", '파트너를 불러오지 못했어요.')));
    } finally {
      setChallengePartnersLoading(false);
    }
  }, [userId, t]);

  useEffect(() => {
    if (view === 'challenge' || showChallengeModal) {
      void loadChallengePartners();
    }
  }, [view, showChallengeModal, loadChallengePartners]);

  useEffect(() => {
    if (view === 'challenge') {
      void loadChallenges();
    }
  }, [loadChallenges, view]);

  useEffect(() => {
    if (!userId) return;
    void loadChallenges();
    void loadTeamInvites();
  }, [loadChallenges, loadTeamInvites, userId, view]);

  const activeQuestions = roundQuestions.length ? roundQuestions : makeRoundQuestions(soloGameType, quizTarget);
  const question = activeQuestions[currentQuestion] || activeQuestions[0];

  const startSoloGame = (type: 'vocab' | 'grammar' | 'pronunciation') => {
    setSoloGameType(type);
    setCurrentQuestion(0);
    setScore(0);
    setSelectedAnswer(null);
    setShowFeedback(false);
    setGameMode('vocab');
    setView('solo');
    setRoundQuestions(makeRoundQuestions(type, quizTarget));
    void (async () => {
      const target = await refreshQuizTarget();
      setRoundQuestions(makeRoundQuestions(type, target));
    })();
  };
  const GAME_TYPE_MAP: Record<'vocab' | 'grammar' | 'pronunciation', GameType> = {
    vocab:         'term-matching',
    grammar:       'grammar-quiz',
    pronunciation: 'pronunciation-drill',
  };
  const handleAnswer = (answer: string) => {
    setSelectedAnswer(answer);
    setShowFeedback(true);
    const isCorrect = answer === question.answer;
    const nextScore = isCorrect ? score + 1 : score;
    if (isCorrect) setScore((prev) => prev + 1);
 
  setTimeout(() => {
    console.log('timeout fired', {
      currentQuestion,
      total: activeQuestions.length,
      activeChallengeId,
      activeTeamQuestGameType,
      userId,
    });

    if (currentQuestion < activeQuestions.length - 1) {
      setCurrentQuestion((prev) => prev + 1);
      setSelectedAnswer(null);
      setShowFeedback(false);
      return;
    }

    console.log('last question reached');

    if (activeChallengeId && userId) {
      console.log('challenge path');
      // ...
    }

    if (activeTeamQuestGameType && userId) {
      console.log('team quest path');
      // ...
    }

    console.log('solo path - userId:', userId);
    if (userId) {
      console.log('calling submitGameResult');
      // ...
    }

    console.log('fallback - no userId');
    setGameMode('results');

    if (currentQuestion < activeQuestions.length - 1) {
      setCurrentQuestion((prev) => prev + 1);
      setSelectedAnswer(null);
      setShowFeedback(false);
      return;
    }
 
    // ── Last question reached ─────────────────────────────────────────────
 
    // Challenge flow: submit score to challenge endpoint
    if (activeChallengeId && userId) {
      void (async () => {
        const ok = await submitChallengeScoreApi(activeChallengeId, userId, nextScore);
        if (ok) {
          toast.success(t('Turn submitted. Now waiting for your partner.', '내 차례를 제출했습니다. 이제 상대 차례입니다.'));
          void loadChallenges();
          void loadPlayerGamePanel();
          setView('challenge');
          setGameMode('menu');
        } else {
          toast.error(t('Could not submit challenge score', '대결 점수를 제출하지 못했습니다'));
          setGameMode('results');
        }
        setActiveChallengeId(null);
      })();
      return;
    }
 
    // Team quest flow: increment quest progress
    if (activeTeamQuestGameType && userId) {
      void (async () => {
        const ok = await incrementTeamQuestProgress(userId, activeTeamQuestGameType);
        if (ok) {
          toast.success(t('Team quest progress updated!', '팀 퀘스트 진행도가 업데이트되었습니다!'));
          void loadPlayerGamePanel();
          if (apiTeam?.id && matchedOpponentTeam?.id) {
            const board = await getTeamVsBoard(apiTeam.id, matchedOpponentTeam.id);
            setTeamVsBoard(board);
          }
        } else {
          toast.error(t('Could not update team quest progress', '팀 퀘스트 진행도를 업데이트하지 못했습니다'));
        }
        setActiveTeamQuestGameType(null);
        setView('teams');
        setGameMode('menu');
      })();
      return;
    }
 
    // Solo flow: submit to backend for XP + badge awards, then show results
    if (userId) {
      setSubmittingResult(true);
      void (async () => {
        try {
          const result = await submitGameResult({
            userId,
            gameType: GAME_TYPE_MAP[soloGameType],
            score: nextScore,
            totalQuestions: activeQuestions.length,
          });
 
          if (result.errorCode === 0) {
            setXpEarned(result.xpAwarded ?? null);
            setNewBadges(result.newBadges ?? []);
            const touched = result.quests ?? [];
            setQuestUpdates(touched);
            for (const q of touched.filter((u) => u.justCompleted)) {
              toast.success(t(`Quest complete: ${q.title} (+${q.xpReward} XP)`, `퀘스트 완료: ${q.title} (+${q.xpReward} XP)`));
            }
            // Refresh the sidebar stats so XP bar & badges update immediately
            void loadPlayerGamePanel();
          } else {
            // Non-fatal: still show results even if submit failed
            setXpEarned(null);
            setNewBadges([]);
            setQuestUpdates([]);
          }
        } catch {
          setXpEarned(null);
          setNewBadges([]);
          setQuestUpdates([]);
        } finally {
          setSubmittingResult(false);
          setGameMode('results');
        }
      })();
      return;
    }
 
    // Fallback (no userId)
    setGameMode('results');
  }, 600);
};

  const resetGame = () => {
    setGameMode('menu');
    setCurrentQuestion(0);
    setScore(0);
    setSelectedAnswer(null);
    setShowFeedback(false);
    setActiveTeamQuestGameType(null);
    setXpEarned(null);
    setNewBadges([]);
    setQuestUpdates([]);
    setView('menu');
  };

  if (view === 'menu') {
    return (
      <div className="size-full flex overflow-y-auto p-6 bg-card">
        <motion.div
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          className="m-auto w-full max-w-md"
        >
          <div className="text-center mb-8">
            <Gamepad2 className="w-9 h-9 text-muted-foreground mx-auto mb-3" strokeWidth={1.5} />
            <h2 className="text-3xl font-bold text-foreground mb-2">
              {t('Language Games', '언어 게임')}
            </h2>
            <p className="text-muted-foreground text-sm">
              {t('Practice and improve your skills', '연습하고 실력을 향상시키세요')}
            </p>
          </div>

          <div className="mb-4 rounded-xl border border-border bg-muted/30 p-3">
            <div className="flex items-center justify-between gap-3">
              {userId && playerLevel != null ? (
                <span className="text-sm font-semibold text-foreground">
                  {t('Lv', 'Lv')} {playerLevel}
                  {playerXp != null && playerXpToNext != null ? (
                    <span className="ml-1.5 text-xs font-normal text-muted-foreground">
                      · {playerXp}/{playerXpToNext} XP
                    </span>
                  ) : null}
                </span>
              ) : <span />}
              <Link
                to={userId ? `/games/profile/${userId}?from=games` : '/games/profile?from=games'}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-accent-blue hover:text-accent-blue/80 whitespace-nowrap"
              >
                {t('View profile', '프로필 보기')}
                <ArrowRight className="h-3 w-3" />
              </Link>
            </div>

            {playerStatsLoading && playerXp === null && !playerActivity ? (
              <div className="mt-3 space-y-2" role="status" aria-busy="true" aria-label={t('Loading your stats…', '통계 불러오는 중…')}>
                <Skeleton className="h-1.5 w-full" />
                <Skeleton className="h-4 w-2/3" />
              </div>
            ) : playerStatsError ? (
              <ErrorBanner className="mt-3 mb-0" message={playerStatsError} onRetry={() => void loadPlayerGamePanel()} />
            ) : !userId ? (
              <p className="mt-2 text-xs text-muted-foreground">
                {t('Sign in to see your stats.', '통계를 보려면 로그인하세요.')}
              </p>
            ) : (
              <div className="mt-3 space-y-3">
                {playerXp != null && playerXpToNext != null && playerXpToNext > 0 ? (
                  <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-accent-blue to-accent-purple transition-all"
                      style={{
                        width: `${Math.min(100, Math.round((playerXp / playerXpToNext) * 100))}%`,
                      }}
                    />
                  </div>
                ) : null}

                {playerBadges.length > 0 ? (
                  <div className="flex flex-wrap gap-1">
                    {playerBadges.slice(0, 8).map((b) => (
                      <span
                        key={`${b.id}-${b.earnedAt || ''}`}
                        className="inline-flex items-center gap-1 rounded-full bg-card px-2 py-0.5 text-[10px] font-medium text-foreground ring-1 ring-border"
                        title={b.description || b.name}
                      >
                        <span className="text-xs leading-none">{b.icon || '🏅'}</span>
                        <span className="max-w-[6rem] truncate">{b.name}</span>
                      </span>
                    ))}
                  </div>
                ) : null}

                {friendsLeaderboard && friendsLeaderboard.total > 1 && friendsLeaderboard.myRank ? (
                  (() => {
                    const myRank = friendsLeaderboard.myRank;
                    const total = friendsLeaderboard.total;
                    const ahead = friendsLeaderboard.entries.find((e) => e.rank === myRank - 1);
                    const aheadName = ahead ? `${ahead.firstName || 'A friend'}` : null;
                    const aheadGap = ahead ? Math.max(0, ahead.xp - friendsLeaderboard.myXp) : 0;
                    return (
                      <div className="flex items-center justify-between rounded-lg bg-card p-2 ring-1 ring-border">
                        <div className="flex items-center gap-2">
                          <Trophy className="h-3.5 w-3.5 text-accent-gold" />
                          <span className="text-[11px] font-semibold text-foreground">
                            #{myRank} {t('of', '/')} {total} {t('friends', '친구')}
                          </span>
                        </div>
                        {aheadName && aheadGap > 0 ? (
                          <span className="text-[10px] text-muted-foreground">
                            {aheadGap} XP {t('to catch', '차이로')} {aheadName}
                          </span>
                        ) : myRank === 1 ? (
                          <span className="text-[10px] font-semibold text-accent-green">{t('Top of the leaderboard 👑', '리더보드 1위 👑')}</span>
                        ) : null}
                      </div>
                    );
                  })()
                ) : null}

                {playerActivity ? (
                  <div className="grid grid-cols-4 gap-1.5">
                    <div className="flex flex-col justify-between rounded-lg bg-card p-2 ring-1 ring-border">
                      <div className="flex items-center gap-1 text-[9px] font-semibold uppercase tracking-wider text-muted-foreground">
                        <Gamepad2 className="h-3 w-3" />
                        {t('Perfect Games', '퍼펙트 게임')}
                      </div>
                      <div className="mt-0.5 text-sm font-bold text-foreground">
                        {playerActivity.perfectRounds}
                      </div>
                    </div>
                    <div className="flex flex-col justify-between rounded-lg bg-card p-2 ring-1 ring-border">
                      <div className="flex items-center gap-1 text-[9px] font-semibold uppercase tracking-wider text-muted-foreground">
                        <BookOpen className="h-3 w-3" />
                        {t('Terms', '단어')}
                      </div>
                      <div className="mt-0.5 text-sm font-bold text-foreground">{playerActivity.termMatching}</div>
                    </div>
                    <div className="flex flex-col justify-between rounded-lg bg-card p-2 ring-1 ring-border">
                      <div className="flex items-center gap-1 text-[9px] font-semibold uppercase tracking-wider text-muted-foreground">
                        <Target className="h-3 w-3" />
                        {t('Grammar', '문법')}
                      </div>
                      <div className="mt-0.5 text-sm font-bold text-foreground">{playerActivity.grammarQuiz}</div>
                    </div>
                    <div className="flex flex-col justify-between rounded-lg bg-card p-2 ring-1 ring-border">
                      <div className="flex items-center gap-1 text-[9px] font-semibold uppercase tracking-wider text-muted-foreground">
                        <Mic className="h-3 w-3" />
                        {t('Pron.', '발음')}
                      </div>
                      <div className="mt-0.5 text-sm font-bold text-foreground">{playerActivity.pronunciation}</div>
                    </div>
                  </div>
                ) : null}
              </div>
            )}
          </div>

          <div className="space-y-4">
            <button
              type="button"
              onClick={() => {
                setHighlightQuestId(null);
                setView('quests');
              }}
              className="relative w-full bg-gradient-to-br from-accent-gold to-accent-gold/80 rounded-2xl p-5 sm:p-6 hover:shadow-lg transition-shadow text-left group"
            >
              {openQuests ? (
                <span className="absolute top-3 right-3 min-w-[1.2rem] h-[1.2rem] px-1 rounded-full bg-card text-accent-gold text-[10px] leading-[1.2rem] text-center font-bold">
                  {openQuests > 9 ? '9+' : openQuests}
                </span>
              ) : null}
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 rounded-xl bg-accent-gold-foreground/15 flex items-center justify-center shrink-0">
                  <Target className="w-6 h-6 text-accent-gold-foreground" />
                </div>
                <div className="flex-1 min-w-0">
                  <h3 className="text-lg sm:text-xl font-semibold text-accent-gold-foreground mb-0.5">
                    {t('Quests', '퀘스트')}
                  </h3>
                  <p className="text-sm text-accent-gold-foreground/80">
                    {t('Complete goals and earn bonus XP', '목표를 달성하고 보너스 XP를 받으세요')}
                  </p>
                </div>
                <ArrowRight className="w-5 h-5 text-accent-gold-foreground/80 group-hover:text-accent-gold-foreground transition-colors shrink-0" />
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                setView('solo');
                setGameMode('menu');
              }}
              className="w-full bg-gradient-to-br from-accent-green to-accent-green/80 rounded-2xl p-5 sm:p-6 hover:shadow-lg transition-shadow text-left group"
            >
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 rounded-xl bg-accent-green-foreground/15 flex items-center justify-center shrink-0">
                  <BookOpen className="w-6 h-6 text-accent-green-foreground" />
                </div>
                <div className="flex-1 min-w-0">
                  <h3 className="text-lg sm:text-xl font-semibold text-accent-green-foreground mb-0.5">
                    {t('Games', '게임')}
                  </h3>
                  <p className="text-sm text-accent-green-foreground/80">
                    {t('Term matching, grammar quiz, and pronunciation drill', '단어 매칭 · 문법 퀴즈 · 발음 드릴')}
                  </p>
                </div>
                <ArrowRight className="w-5 h-5 text-accent-green-foreground/80 group-hover:text-accent-green-foreground transition-colors shrink-0" />
              </div>
            </button>

            <button
              type="button"
              onClick={() => setView('challenge')}
              className="relative w-full bg-gradient-to-br from-accent-orange to-destructive rounded-2xl p-5 sm:p-6 hover:shadow-lg transition-shadow text-left group"
            >
              {challengeNotifCount > 0 ? (
                <span className="absolute top-3 right-3 min-w-[1.2rem] h-[1.2rem] px-1 rounded-full bg-card text-accent-orange text-[10px] leading-[1.2rem] text-center font-bold">
                  {challengeNotifCount > 9 ? '9+' : challengeNotifCount}
                </span>
              ) : null}
              <div className="flex items-center justify-between">
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <Swords className="w-5 h-5 text-accent-orange-foreground" />
                    <h3 className="text-xl font-semibold text-accent-orange-foreground">
                      {t('1v1 Challenges', '1대1 대결')}
                    </h3>
                  </div>
                  <p className="text-sm text-accent-orange-foreground/80">
                    {t('Challenge your partners to vocabulary battles', '파트너와 어휘 대결')}
                  </p>
                </div>
                <ArrowRight className="w-6 h-6 text-accent-orange-foreground group-hover:translate-x-1 transition-transform" />
              </div>
            </button>

            <button
              type="button"
              onClick={() => setView('teams')}
              className="relative w-full bg-gradient-to-br from-accent-purple to-accent-blue rounded-2xl p-5 sm:p-6 hover:shadow-lg transition-shadow text-left group"
            >
              {teamNotifCount > 0 ? (
                <span className="absolute top-3 right-3 min-w-[1.2rem] h-[1.2rem] px-1 rounded-full bg-card text-accent-blue text-[10px] leading-[1.2rem] text-center font-bold">
                  {teamNotifCount > 9 ? '9+' : teamNotifCount}
                </span>
              ) : null}
              <div className="flex items-center justify-between">
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <Users className="w-5 h-5 text-accent-purple-foreground" />
                    <h3 className="text-xl font-semibold text-accent-purple-foreground">
                      {t('Team Battles', '팀 대결')}
                    </h3>
                  </div>
                  <p className="text-sm text-accent-purple-foreground/80">
                    {t('Form teams and compete against others', '팀을 만들어 다른 팀과 대결')}
                  </p>
                  {teamInvites.length > 0 ? (
                    <p className="mt-1 text-xs text-accent-purple-foreground/80">
                      {t('Invites:', '초대:')}{' '}
                      {teamInvites
                        .slice(0, 2)
                        .map((invite) => getInviteTeamName(invite, t))
                        .join(', ')}
                      {teamInvites.length > 2 ? ` +${teamInvites.length - 2}` : ''}
                    </p>
                  ) : null}
                </div>
                <ArrowRight className="w-6 h-6 text-accent-purple-foreground group-hover:translate-x-1 transition-transform" />
              </div>
            </button>
          </div>
        </motion.div>
      </div>
    );
  }

  if (view === 'quests' && userId) {
    return (
      <QuestList
        userId={userId}
        highlightQuestId={highlightQuestId}
        onPlay={(game) => startSoloGame(game)}
        onBack={() => {
          setHighlightQuestId(null);
          setView('menu');
        }}
      />
    );
  }

  if (view === 'challenge') {
    const fromFriends = searchParams.get('from') === 'friends';
    return (
      <div className="size-full overflow-y-auto bg-gradient-to-b from-accent-orange-soft to-muted/30">
        <div className="max-w-2xl mx-auto p-6">
          <button
            onClick={() => {
              if (fromFriends) navigate('/partners');
              else setView('menu');
            }}
            className="mb-6 text-muted-foreground hover:text-foreground flex items-center gap-2"
          >
            ← {fromFriends ? t('Back to friends', '친구 목록') : t('Back', '뒤로')}
          </button>

          <div className="mb-6">
            <h2 className="text-2xl font-bold text-foreground mb-1">
              {t('1v1 Challenges', '1대1 대결')}
            </h2>
            <p className="text-muted-foreground">
              {t('Challenge your partners to compete', '파트너와 경쟁하세요')}
            </p>
          </div>

          <button
            type="button"
            onClick={() => setShowChallengeModal(true)}
            className="w-full bg-accent-orange text-accent-orange-foreground py-4 rounded-xl font-semibold hover:bg-accent-orange/90 flex items-center justify-center gap-2 mb-6 shadow-sm"
          >
            <span aria-hidden>⚔️</span>
            {t('New Challenge', '새 대결')}
          </button>

          <div className="space-y-4">
            {challengesLoading ? (
              <div className="space-y-3" role="status" aria-busy="true" aria-label={t('Loading challenges…', '대결 불러오는 중…')}>
                {[0, 1].map((i) => (
                  <div key={i} className="rounded-2xl border border-border bg-card p-4 space-y-3">
                    <Skeleton className="h-4 w-40 max-w-full" />
                    <Skeleton className="h-3 w-28" />
                    <Skeleton className="h-8 w-24" />
                  </div>
                ))}
              </div>
            ) : null}
            {challengesError ? (
              <ErrorBanner message={challengesError} onRetry={() => void loadChallenges()} />
            ) : null}
            {!challengesLoading && !challengesError && challenges.length === 0 ? (
              <EmptyState
                icon={Swords}
                title={t('No challenges yet', '아직 대결이 없습니다')}
                body={t('Challenge a partner to start your first match.', '파트너에게 도전해 첫 대결을 시작해 보세요.')}
              />
            ) : null}
            {challenges.map(challenge => {
              const isChallenger = Number(challenge.challengerId) === Number(userId);
              const opponentName = isChallenger
                ? `${challenge.challenged?.firstName || ''} ${challenge.challenged?.lastName || ''}`.trim() || `User ${challenge.challengedId}`
                : `${challenge.challenger?.firstName || ''} ${challenge.challenger?.lastName || ''}`.trim() || `User ${challenge.challengerId}`;
              const myScore = isChallenger ? challenge.challengerScore : challenge.challengedScore;
              const opponentScore = isChallenger ? challenge.challengedScore : challenge.challengerScore;
              const myTurn =
                challenge.status === 'pending'
                  ? !isChallenger
                  : challenge.status === 'accepted' || challenge.status === 'in_progress'
                    ? myScore == null
                    : false;
              const statusLabel =
                challenge.status === 'pending'
                  ? myTurn ? t('My turn', '내 차례') : ''
                  : challenge.status === 'accepted' || challenge.status === 'in_progress'
                    ? myTurn ? t('My turn', '내 차례') : ''
                    : challenge.status === 'completed'
                      ? t('Completed', '완료')
                      : t('Ended', '종료');
              return (
              <div
                key={challenge.id}
                className="bg-card rounded-2xl border border-border p-6"
              >
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h3 className="font-semibold text-foreground mb-1">
                      {t('VS', '대')} {opponentName}
                    </h3>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className={`text-xs px-2 py-1 rounded-full ${
                        challenge.status === 'in_progress' || challenge.status === 'accepted' ? 'bg-accent-orange-soft text-accent-orange' :
                        challenge.status === 'pending' ? 'bg-accent-gold-soft text-accent-gold' :
                        'bg-muted text-foreground'
                      }`}>
                        {statusLabel || t('In progress', '진행 중')}
                      </span>
                      {(() => {
                        const gt = String(challenge.gameType || 'vocab');
                        const label =
                          gt === 'grammar' || gt === 'grammar-quiz'
                            ? `🎯 ${t('Grammar', '문법')}`
                            : gt === 'pronunciation' || gt === 'pronunciation-drill'
                              ? `🎤 ${t('Pronunciation', '발음')}`
                              : `📖 ${t('Term Match', '단어')}`;
                        return (
                          <span className="text-xs px-2 py-1 rounded-full bg-accent-blue-soft text-accent-blue font-medium">
                            {label}
                          </span>
                        );
                      })()}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        if (!userId) return;
                        if (!window.confirm(t('Delete this challenge?', '이 도전을 삭제하시겠습니까?'))) return;
                        const ok = await deleteChallengeApi(String(challenge.id), userId);
                        if (ok) {
                          toast.success(t('Challenge deleted', '도전을 삭제했습니다'));
                          void loadChallenges();
                        } else {
                          toast.error(t('Could not delete', '삭제하지 못했습니다'));
                        }
                      }}
                      aria-label={t('Delete challenge', '도전 삭제')}
                      title={t('Delete challenge', '도전 삭제')}
                      className="text-muted-foreground hover:text-destructive"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                    <Swords className="w-6 h-6 text-accent-orange" />
                  </div>
                </div>

                {challenge.status === 'completed' ? (() => {
                  const meWon = challenge.winnerId != null && Number(challenge.winnerId) === Number(userId);
                  const tied = challenge.winnerId == null;
                  const winnerName = tied
                    ? null
                    : Number(challenge.winnerId) === Number(challenge.challengerId)
                      ? `${challenge.challenger?.firstName || ''} ${challenge.challenger?.lastName || ''}`.trim() || `User ${challenge.challengerId}`
                      : `${challenge.challenged?.firstName || ''} ${challenge.challenged?.lastName || ''}`.trim() || `User ${challenge.challengedId}`;
                  return (
                    <div>
                      <div className={`rounded-xl px-4 py-3 mb-3 text-center font-semibold ${
                        tied ? 'bg-muted text-foreground'
                          : meWon ? 'bg-accent-green-soft text-accent-green'
                          : 'bg-destructive/10 text-destructive'
                      }`}>
                        {tied
                          ? t('Tied!', '무승부!')
                          : meWon
                            ? `🏆 ${t('You won!', '승리!')}`
                            : `😢 ${winnerName} ${t('won', '승')}`}
                      </div>
                      <div className="flex items-center justify-between text-sm text-muted-foreground mb-1">
                        <span>{t('Your Score', '내 점수')}</span>
                        <span className="font-bold text-accent-blue">{myScore ?? 0}</span>
                      </div>
                      <div className="flex items-center justify-between text-sm text-muted-foreground">
                        <span>{t('Opponent Score', '상대 점수')}</span>
                        <span className="font-bold text-accent-orange">{opponentScore ?? 0}</span>
                      </div>
                    </div>
                  );
                })() : null}
                {challenge.status !== 'completed' && challenge.status !== 'declined' && challenge.status !== 'expired' && (
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-sm text-muted-foreground">{t('Your Score', '내 점수')}</span>
                      <span className="text-2xl font-bold text-accent-blue">{myScore ?? 0}</span>
                    </div>
                    <div className="flex items-center justify-between mb-4">
                      <span className="text-sm text-muted-foreground">{t('Opponent Score', '상대 점수')}</span>
                      <span className="text-2xl font-bold text-accent-orange">{opponentScore ?? 0}</span>
                    </div>
                    {challenge.status === 'pending' && myTurn ? (
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={async () => {
                            if (!userId) return;
                            const ok = await declineChallengeApi(String(challenge.id), userId);
                            if (ok) {
                              toast.success(t('Challenge declined', '대결을 거절했습니다'));
                              void loadChallenges();
                            }
                          }}
                          className="flex-1 bg-muted text-foreground py-3 rounded-lg font-medium"
                        >
                          {t('Decline', '거절')}
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            if (!userId) return;
                            const ok = await acceptChallengeApi(String(challenge.id), userId);
                            if (ok) {
                              toast.success(t('Challenge accepted', '대결을 수락했습니다'));
                              void loadChallenges();
                            }
                          }}
                          className="flex-1 bg-accent-orange text-accent-orange-foreground py-3 rounded-lg font-medium hover:bg-accent-orange/90"
                        >
                          {t('Accept', '수락')}
                        </button>
                      </div>
                    ) : (
                      <button
                        onClick={() => {
                          if (!myTurn) {
                            toast.message(t("It's your partner's turn", '상대 차례입니다'));
                            return;
                          }
                          setActiveChallengeId(String(challenge.id));
                          startSoloGame('vocab');
                        }}
                        disabled={!myTurn}
                        className="w-full bg-accent-orange text-accent-orange-foreground py-3 rounded-lg font-medium hover:bg-accent-orange/90 disabled:opacity-50"
                      >
                        {myTurn ? t('Continue Challenge', '대결 계속하기') : t("Opponent's turn", '상대 차례')}
                      </button>
                    )}
                  </div>
                )}
              </div>
              );
            })}
          </div>

          {showChallengeModal && (
            <div className="fixed inset-0 bg-overlay flex items-center justify-center p-4 sm:p-6 z-50">
              <motion.div
                initial={{ scale: 0.9, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                className="bg-card rounded-2xl p-6 max-w-md w-full max-h-[calc(100dvh-2rem)] sm:max-h-[calc(100dvh-3rem)] overflow-y-auto"
                onKeyDown={(e) => {
                  if (e.key !== 'Enter') return;
                  if (!selectedChallengePartnerId || !userId) return;
                  e.preventDefault();
                  const selected = challengePartners.find((p) => p.id === selectedChallengePartnerId);
                  if (!selected) return;
                  void (async () => {
                    const created = await createChallengeApi(userId, selected.id, selectedChallengeGameType);
                    if (created) {
                      setShowChallengeModal(false);
                      toast.success(t('Challenge sent! Waiting for their turn.', '대결을 보냈습니다! 상대 차례를 기다리세요.'));
                      void loadChallenges();
                    } else {
                      toast.error(t('Could not create challenge', '대결을 만들지 못했습니다'));
                    }
                  })();
                }}
              >
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-xl font-bold text-foreground">
                    {t('Challenge a Partner', '파트너에게 도전')}
                  </h3>
                  <Link
                    to="/partners"
                    onClick={() => setShowChallengeModal(false)}
                    className="text-xs font-semibold text-muted-foreground hover:text-foreground"
                  >
                    {t('← Back to friends', '← 친구 목록')}
                  </Link>
                </div>
                <div className="space-y-3 mb-6">
                  {challengePartnersLoading ? (
                    <div className="space-y-2" role="status" aria-busy="true" aria-label={t('Loading partners…', '파트너 불러오는 중…')}>
                      <Skeleton className="h-12 w-full rounded-lg" />
                      <Skeleton className="h-12 w-full rounded-lg" />
                    </div>
                  ) : challengePartnersError ? (
                    <ErrorBanner className="mb-0" message={challengePartnersError} onRetry={() => void loadChallengePartners()} />
                  ) : challengePartners.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-border p-4 text-sm text-muted-foreground text-center">
                      {t('No accepted partners yet.', '아직 수락된 파트너가 없습니다.')}
                    </div>
                  ) : (
                    challengePartners.map((partner) => (
                      <button
                        key={partner.id}
                        type="button"
                        onClick={() => setSelectedChallengePartnerId(partner.id)}
                        className={`w-full p-4 rounded-lg border text-left transition-colors ${
                          selectedChallengePartnerId === partner.id
                            ? 'border-accent-orange bg-accent-orange-soft'
                            : 'border-border hover:bg-muted/50'
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <div className="text-3xl">{partner.avatar}</div>
                          <div>
                            <div className="font-semibold text-foreground">{partner.name}</div>
                            <div className="text-sm text-muted-foreground">{partner.level}</div>
                          </div>
                        </div>
                      </button>
                    ))
                  )}
                </div>
                <div className="mb-5">
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">
                    {t('Game type', '게임 종류')}
                  </p>
                  <div className="grid grid-cols-3 gap-2">
                    {([
                      { value: 'vocab' as const, label: t('Term Match', '단어'), icon: '📖' },
                      { value: 'grammar' as const, label: t('Grammar', '문법'), icon: '🎯' },
                      { value: 'pronunciation' as const, label: t('Pron.', '발음'), icon: '🎤' },
                    ]).map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setSelectedChallengeGameType(opt.value)}
                        className={`rounded-lg border px-2 py-2 text-xs font-semibold transition-colors ${
                          selectedChallengeGameType === opt.value
                            ? 'border-accent-orange bg-accent-orange-soft text-accent-orange'
                            : 'border-border bg-card text-foreground hover:bg-muted/50'
                        }`}
                      >
                        <span className="mr-1">{opt.icon}</span>
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="flex gap-3">
                  <button
                    onClick={() => setShowChallengeModal(false)}
                    className="flex-1 bg-muted text-foreground py-3 rounded-lg font-medium"
                  >
                    {t('Cancel', '취소')}
                  </button>
                  <button
                    onClick={() => {
                      if (!selectedChallengePartnerId) {
                        toast.error(t('Choose a partner first', '먼저 파트너를 선택하세요'));
                        return;
                      }
                      const selected = challengePartners.find((p) => p.id === selectedChallengePartnerId);
                      if (!selected) {
                        toast.error(t('Choose a partner first', '먼저 파트너를 선택하세요'));
                        return;
                      }
                      if (!userId) return;
                      void (async () => {
                        const created = await createChallengeApi(userId, selected.id, selectedChallengeGameType);
                        if (created) {
                          setShowChallengeModal(false);
                          toast.success(t('Challenge sent! Waiting for their turn.', '대결을 보냈습니다! 상대 차례를 기다리세요.'));
                          void loadChallenges();
                        } else {
                          toast.error(t('Could not create challenge', '대결을 만들지 못했습니다'));
                        }
                      })();
                    }}
                    disabled={!selectedChallengePartnerId}
                    className="flex-1 bg-accent-orange text-accent-orange-foreground py-3 rounded-lg font-medium disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {t('Challenge', '도전')}
                  </button>
                </div>
              </motion.div>
            </div>
          )}
        </div>
      </div>
    );
  }

  if (view === 'solo' && gameMode === 'menu') {
    return (
      <div className="size-full flex items-center justify-center p-6 bg-card">
        <div className="w-full max-w-md space-y-3">
          <button onClick={resetGame} className="text-sm text-muted-foreground hover:text-foreground">
            ← {t('Back', '뒤로')}
          </button>
          <h3 className="text-xl font-bold text-foreground">{t('Choose a game mode', '게임 모드 선택')}</h3>
          <button
            type="button"
            onClick={() => startSoloGame('vocab')}
            className="w-full rounded-xl border border-border bg-card p-4 text-left hover:shadow-sm"
          >
            <div className="flex items-center gap-3">
              <BookOpen className="w-5 h-5 text-foreground" />
              <div>
                <p className="font-semibold text-foreground">{t('Term Matching', '단어 매칭')}</p>
                <p className="text-xs text-muted-foreground">{t('Random vocabulary quiz each round', '매 라운드 랜덤 어휘 퀴즈')}</p>
              </div>
            </div>
          </button>
          <button
            type="button"
            onClick={() => startSoloGame('grammar')}
            className="w-full rounded-xl border border-border bg-card p-4 text-left hover:shadow-sm"
          >
            <div className="flex items-center gap-3">
              <FileText className="w-5 h-5 text-foreground" />
              <div>
                <p className="font-semibold text-foreground">{t('Grammar Quiz', '문법 퀴즈')}</p>
                <p className="text-xs text-muted-foreground">{t('Sentence patterns and particles', '문장 패턴과 조사')}</p>
              </div>
            </div>
          </button>
          <button
            type="button"
            onClick={() => startSoloGame('pronunciation')}
            className="w-full rounded-xl border border-border bg-card p-4 text-left hover:shadow-sm"
          >
            <div className="flex items-center gap-3">
              <Mic className="w-5 h-5 text-foreground" />
              <div>
                <p className="font-semibold text-foreground">{t('Pronunciation Drill', '발음 드릴')}</p>
                <p className="text-xs text-muted-foreground">{t('Sound and rhythm focused', '소리와 리듬 중심')}</p>
              </div>
            </div>
          </button>
        </div>
      </div>
    );
  }

  if (view === 'teams') {
    const memberLabels =
      apiTeam?.members?.map((m) => {
        if (userId && Number(m.userId) === Number(userId)) {
          const u = m.user;
          if (u?.firstName || u?.lastName) {
            return `${[u.firstName, u.lastName].filter(Boolean).join(' ')} (${t('you', '나')})`;
          }
          return t('You', '나');
        }
        const u = m.user;
        if (u?.firstName || u?.lastName) {
          return [u.firstName, u.lastName].filter(Boolean).join(' ');
        }
        return t('Member', '멤버');
      }) ?? [];

    return (
      <div className="size-full overflow-y-auto bg-gradient-to-b from-accent-blue-soft to-muted/30">
        <div className="max-w-2xl mx-auto p-6">
          <button
            type="button"
            onClick={() => setView('menu')}
            className="mb-6 text-muted-foreground hover:text-foreground flex items-center gap-2"
          >
            ← {t('Back', '뒤로')}
          </button>

          <div className="mb-6">
            <h2 className="text-2xl font-bold text-foreground mb-1">
              {t('Team Battles', '팀 대결')}
            </h2>
            <p className="text-muted-foreground">
              {t('Create teams and compete together', '팀을 만들어 함께 경쟁하세요')}
            </p>
          </div>

          {!userId ? (
            <p className="text-sm text-muted-foreground mb-4">
              {t('Sign in to use teams.', '팀 기능을 쓰려면 로그인하세요.')}
            </p>
          ) : null}

          <button
            type="button"
            disabled={!userId || !!apiTeam}
            onClick={() => {
              setNewTeamName('');
              setShowTeamModal(true);
            }}
            className="w-full bg-accent-blue text-accent-blue-foreground py-4 rounded-lg font-medium hover:bg-accent-blue/90 flex items-center justify-center gap-2 mb-6 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Plus className="w-5 h-5" />
            {t('Create Team', '팀 만들기')}
          </button>

          {teamLoading && !apiTeam ? (
            <div className="space-y-3 py-4" role="status" aria-busy="true" aria-label={t('Loading your team…', '팀 불러오는 중…')}>
              <Skeleton className="h-6 w-40" />
              <Skeleton className="h-24 w-full rounded-2xl" />
              <Skeleton className="h-16 w-full rounded-2xl" />
            </div>
          ) : teamError && !apiTeam ? (
            <ErrorBanner message={teamError} onRetry={() => void refreshTeam()} />
          ) : (
            <div className="space-y-4">
              {teamInvitesLoading ? (
                <div className="flex justify-center py-3">
                  <Loader2 className="w-5 h-5 animate-spin text-accent-blue" />
                </div>
              ) : null}
              {teamInvites.length > 0 ? (
                <div className="rounded-2xl border border-accent-blue/40 bg-accent-blue-soft p-4">
                  <h4 className="text-sm font-semibold text-accent-blue mb-3">
                    {t('Team invites for you', '받은 팀 초대')}
                  </h4>
                  <div className="space-y-3">
                    {teamInvites.map((invite) => (
                      <div key={invite.id} className="rounded-xl border border-accent-blue/40 bg-card px-3 py-3">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-foreground truncate">
                              {getInviteTeamName(invite, t)}
                            </p>
                            <p className="text-xs text-muted-foreground truncate mt-0.5">
                              {t('Invited by', '초대한 사람')}:{' '}
                              {`${invite.inviter?.firstName || ''} ${invite.inviter?.lastName || ''}`.trim() ||
                                t('Team owner', '팀장')}
                            </p>
                          </div>
                          <span className="text-xs rounded-full bg-accent-blue-soft text-accent-blue px-2 py-0.5 shrink-0">
                            {t('Pending', '대기중')}
                          </span>
                        </div>
                        <div className="mt-3 flex gap-2">
                          <button
                            type="button"
                            disabled={actingTeamInviteId === invite.id}
                            onClick={async () => {
                              if (!userId) return;
                              setActingTeamInviteId(invite.id);
                              const ok = await declineTeamInvite(invite.id, userId);
                              setActingTeamInviteId(null);
                              if (ok) {
                                toast.success(t('Invite declined', '초대를 거절했습니다'));
                                void loadTeamInvites();
                              }
                            }}
                            className="flex-1 rounded-lg border border-border bg-card py-2 text-sm font-medium text-foreground hover:bg-muted/50"
                          >
                            {t('Decline', '거절')}
                          </button>
                          <button
                            type="button"
                            disabled={actingTeamInviteId === invite.id}
                            onClick={async () => {
                              if (!userId) return;
                              setActingTeamInviteId(invite.id);
                              const res = await acceptTeamInvite(invite.id, userId);
                              setActingTeamInviteId(null);
                              if (res?.team) {
                                toast.success(t('Joined team', '팀에 참가했습니다'));
                                void refreshTeam();
                                void loadTeamInvites();
                              }
                            }}
                            className="flex-1 rounded-lg bg-accent-blue py-2 text-sm font-semibold text-accent-blue-foreground hover:bg-accent-blue/90"
                          >
                            {t('Accept', '수락')}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
              {apiTeam ? (
                <div className="bg-card rounded-2xl border border-border p-6">
                  <div className="flex items-start justify-between mb-4">
                    <div>
                      <h3 className="text-xl font-bold text-foreground mb-1 flex items-center gap-2">
                        <span>{apiTeam.logo || '🏆'}</span>
                        {apiTeam.name}
                      </h3>
                      <div className="flex items-center gap-2 text-sm text-muted-foreground">
                        <Users className="w-4 h-4" />
                        <span>
                          {memberLabels.length} {t('members', '멤버')}
                        </span>
                      </div>
                      {apiTeam.inviteCode ? (
                        <p className="text-xs text-muted-foreground mt-2 font-mono">
                          {t('Invite code', '초대 코드')}: {apiTeam.inviteCode}
                        </p>
                      ) : null}
                    </div>
                    <Crown className="w-6 h-6 text-accent-gold shrink-0" />
                  </div>

                  <div className="flex flex-wrap gap-2 mb-4">
                    {memberLabels.map((label, index) => (
                      <span
                        key={`${label}-${index}`}
                        className="px-3 py-1 bg-accent-blue-soft text-accent-blue rounded-full text-sm font-medium"
                      >
                        {label}
                      </span>
                    ))}
                  </div>

                  <div className="grid grid-cols-2 gap-4 mb-4">
                    <div className="text-center p-3 bg-accent-green-soft rounded-lg">
                      <div className="text-2xl font-bold text-accent-green">{apiTeam.totalXP ?? 0}</div>
                      <div className="text-xs text-muted-foreground">{t('Team XP', '팀 XP')}</div>
                    </div>
                    <div className="text-center p-3 bg-destructive/5 rounded-lg">
                      <div className="text-2xl font-bold text-destructive">{memberLabels.length}</div>
                      <div className="text-xs text-foreground">{t('Roster', '로스터')}</div>
                    </div>
                  </div>

                  {matchedOpponentTeam ? (
                    <div className="mb-4 rounded-2xl border border-accent-blue/40 bg-gradient-to-b from-accent-blue-soft to-card p-4 shadow-sm">
                      <div className="flex items-start justify-between gap-3 mb-3">
                        <div>
                          <p className="text-[11px] uppercase tracking-wide text-accent-blue font-semibold">
                            {t('Team Quest Race', '팀 퀘스트 레이스')}
                          </p>
                          <h3 className="mt-1 text-base font-bold text-foreground">
                            {apiTeam.name} <span className="text-accent-blue">VS</span> {matchedOpponentTeam.name}
                          </h3>
                        </div>
                        <span className="text-[10px] rounded-full bg-accent-blue-soft text-accent-blue px-2 py-1 font-semibold whitespace-nowrap">
                          {t('Active', '진행중')}
                        </span>
                      </div>
                      <p className="text-xs text-muted-foreground mb-3">
                        {t(
                          'Complete quests before the other team. If both finish, earliest completion wins.',
                          '상대 팀보다 먼저 퀘스트를 완료하세요. 둘 다 완료하면 더 빨리 끝낸 팀이 승리합니다.'
                        )}
                      </p>
                      <div className="space-y-3">
                        {teamVsLoading ? (
                          <div className="flex justify-center py-6">
                            <Loader2 className="w-5 h-5 animate-spin text-accent-blue" />
                          </div>
                        ) : null}
                        {(teamVsBoard?.quests ?? []).map((quest) => (
                          <div key={`inline-quest-${quest.questId}`} className="rounded-xl border border-border p-3 bg-card">
                            <div className="flex items-start justify-between gap-3">
                              <div>
                                <p className="text-sm font-semibold text-foreground">{quest.title}</p>
                                <p className="text-xs text-muted-foreground">{quest.description}</p>
                              </div>
                              <span
                                className={`text-[10px] px-2 py-1 rounded-full font-semibold whitespace-nowrap ${
                                  quest.leader === 'team'
                                    ? 'bg-accent-green-soft text-accent-green'
                                    : quest.leader === 'opponent'
                                      ? 'bg-destructive/10 text-destructive'
                                      : 'bg-muted text-foreground'
                                }`}
                              >
                                {quest.leader === 'team'
                                  ? t('Your team leads', '내 팀 우세')
                                  : quest.leader === 'opponent'
                                    ? t('Opponent leads', '상대 팀 우세')
                                    : t('Tied', '동점')}
                              </span>
                            </div>
                            <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                              <div>
                                <p className="text-muted-foreground truncate">{apiTeam.name}</p>
                                <p className="font-semibold text-foreground">
                                  {quest.team.progress}/{quest.goal}
                                </p>
                              </div>
                              <div className="text-right">
                                <p className="text-muted-foreground truncate">{matchedOpponentTeam.name}</p>
                                <p className="font-semibold text-foreground">
                                  {quest.opponent.progress}/{quest.goal}
                                </p>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                const modeMap: Record<string, 'vocab' | 'grammar' | 'pronunciation'> = {
                                  'term-matching': 'vocab',
                                  'grammar-quiz': 'grammar',
                                  'pronunciation-drill': 'pronunciation',
                                };
                                const targetMode = modeMap[String(quest.gameType || '')] || 'vocab';
                                setActiveChallengeId(null);
                                setActiveTeamQuestGameType(String(quest.gameType || 'term-matching'));
                                startSoloGame(targetMode);
                              }}
                              className="mt-3 w-full rounded-lg bg-accent-blue text-accent-blue-foreground py-2 text-xs font-semibold hover:bg-accent-blue/90"
                            >
                              {t('Play this quest', '이 퀘스트 플레이')}
                            </button>
                          </div>
                        ))}
                        {!teamVsLoading && (teamVsBoard?.quests ?? []).length === 0 ? (
                          <p className="text-center text-xs text-muted-foreground py-4">
                            {t('No active quests yet.', '아직 진행 중인 퀘스트가 없습니다.')}
                          </p>
                        ) : null}
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          if (!userId) return;
                          await endTeamMatch(userId);
                          setMatchedOpponentTeam(null);
                          setWaitingForMatch(false);
                          setTeamVsBoard(null);
                          toast.message(t('Match ended', '매치가 종료되었습니다'));
                        }}
                        className="mt-4 w-full rounded-lg border border-border bg-card text-foreground py-2 text-xs font-semibold hover:bg-muted/50"
                      >
                        {t('End match', '매치 종료')}
                      </button>
                    </div>
                  ) : null}

                  <div className="rounded-xl border border-border bg-muted/30 p-4 mb-4 space-y-3">
                    <div>
                      <h4 className="text-sm font-semibold text-foreground mb-0.5">
                        {t('Invite friends to this team', '친구를 이 팀에 초대하기')}
                      </h4>
                      <p className="text-xs text-muted-foreground">
                        {myTeamRole === 'owner'
                          ? t(
                              'Only accepted friends who are not already in this team appear here.',
                              '이 팀에 없는 수락된 친구만 여기에 표시됩니다.'
                            )
                          : t(
                              'Only the team owner can send team invites.',
                              '팀 초대는 팀장만 보낼 수 있습니다.'
                            )}
                      </p>
                    </div>

                    {teamFriendPoolLoading && teamFriendPool.length === 0 ? (
                      <div className="flex justify-center py-3">
                        <Loader2 className="w-5 h-5 animate-spin text-accent-blue" />
                      </div>
                    ) : teamFriendPool.length === 0 ? (
                      <div className="text-xs text-muted-foreground rounded-lg border border-dashed border-border bg-card p-3">
                        {t(
                          'No invite-ready friends found. Accept friends first or ask them to leave their current team.',
                          '초대 가능한 친구가 없습니다. 먼저 친구를 수락하거나, 친구가 기존 팀에서 나오도록 해주세요.'
                        )}
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {teamFriendPool.map((friend) => (
                          <div
                            key={friend.id}
                            className="flex items-center justify-between gap-3 rounded-lg border border-border bg-card px-3 py-2"
                          >
                            <span className="text-sm text-foreground">
                              {[friend.firstName, friend.lastName].filter(Boolean).join(' ').trim() || 'Partner'}
                            </span>
                            <button
                              type="button"
                              disabled={
                                myTeamRole !== 'owner' ||
                                invitingFriendId === Number(friend.id) ||
                                pendingInvitedFriendIds.has(Number(friend.id))
                              }
                              onClick={async () => {
                                if (!userId) return;
                                setInvitingFriendId(Number(friend.id));
                                try {
                                  await sendTeamInvite(userId, String(friend.id));
                                  setPendingInvitedFriendIds((prev) => {
                                    const next = new Set(prev);
                                    next.add(Number(friend.id));
                                    return next;
                                  });
                                  toast.success(t('Invite sent', '초대를 보냈습니다'));
                                } catch (err: unknown) {
                                  toast.error(actionErrorMessage(err, t, t('Could not send invite', '초대를 보내지 못했습니다')));
                                } finally {
                                  setInvitingFriendId(null);
                                  void loadTeamFriendPool();
                                }
                              }}
                              className="px-3 py-1.5 rounded-lg text-xs font-medium bg-accent-blue text-accent-blue-foreground hover:bg-accent-blue/90 disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center gap-1"
                            >
                              {invitingFriendId === Number(friend.id) ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : null}
                              {pendingInvitedFriendIds.has(Number(friend.id))
                                ? t('Pending', '대기중')
                                : t('Invite', '초대')}
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={async () => {
                      if (!userId) return;
                      await endTeamMatch(userId);
                      const ok = await leaveTeam(userId);
                      if (!ok) {
                        toast.error(t('Could not leave team', '팀에서 나가지 못했습니다'));
                        return;
                      }
                      toast.success(t('You left the team', '팀에서 나왔습니다'));
                      setMatchedOpponentTeam(null);
                      setWaitingForMatch(false);
                      setTeamVsBoard(null);
                      await refreshTeam();
                      await loadTeamInvites();
                    }}
                    className="mb-4 w-full rounded-lg border border-destructive/40 bg-card text-destructive py-2.5 text-sm font-semibold hover:bg-destructive/5"
                  >
                    {t('Leave Team', '팀 나가기')}
                  </button>

                  {!matchedOpponentTeam ? (
                    <button
                      type="button"
                      onClick={async () => {
                        if (!userId) return;
                        setFindingMatch(true);
                        try {
                          const res = await findTeamMatch(userId);
                          if (res?.matched && res.opponent) {
                            setMatchedOpponentTeam(res.opponent);
                            setWaitingForMatch(false);
                            toast.success(
                              t('Matched against team', '상대 팀 매칭됨') + `: ${res.opponent.name || 'Opponent'}`
                            );
                          } else {
                            setMatchedOpponentTeam(null);
                            setWaitingForMatch(true);
                            toast.message(
                              t('Waiting for an opponent team', '상대 팀을 기다리는 중'),
                              {
                                description: t(
                                  "We'll match you as soon as another team taps Find Match.",
                                  '다른 팀이 매치 찾기를 누르면 바로 매칭됩니다.'
                                ),
                              }
                            );
                          }
                        } finally {
                          setFindingMatch(false);
                        }
                      }}
                      className="w-full bg-accent-blue text-accent-blue-foreground py-3 rounded-lg font-medium hover:bg-accent-blue/90 disabled:opacity-50 inline-flex items-center justify-center gap-2"
                      disabled={findingMatch || waitingForMatch}
                    >
                      {(findingMatch || waitingForMatch) ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                      {waitingForMatch
                        ? t('Waiting for opponent…', '상대 팀 대기 중…')
                        : t('Find Match', '매치 찾기')}
                    </button>
                  ) : null}
                </div>
              ) : (
                <div className="rounded-2xl border border-dashed border-border bg-card/80 p-8 text-center text-muted-foreground text-sm">
                  {t(
                    'You are not in a team yet. Create one with a unique name, then share the invite code with friends.',
                    '아직 팀이 없습니다. 팀 이름을 정하고 친구에게 초대 코드를 공유하세요.'
                  )}
                </div>
              )}
            </div>
          )}


          {showTeamModal && (
            <div className="fixed inset-0 bg-overlay flex items-center justify-center p-4 sm:p-6 z-50">
              <motion.div
                initial={{ scale: 0.9, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                className="bg-card rounded-2xl p-6 max-w-md w-full max-h-[calc(100dvh-2rem)] sm:max-h-[calc(100dvh-3rem)] overflow-y-auto"
                onKeyDown={(e) => {
                  if (e.key !== 'Enter') return;
                  if (creatingTeam || !userId || !newTeamName.trim()) return;
                  e.preventDefault();
                  void (async () => {
                    setCreatingTeam(true);
                    try {
                      const { inviteCode } = await createTeam(userId, newTeamName.trim());
                      toast.success(
                        t('Team created!', '팀이 만들어졌습니다!') +
                          (inviteCode ? ` Code: ${inviteCode}` : '')
                      );
                      setShowTeamModal(false);
                      await refreshTeam();
                    } catch (err: unknown) {
                      toast.error(actionErrorMessage(err, t, t('Could not create team', '팀을 만들 수 없습니다')));
                    } finally {
                      setCreatingTeam(false);
                    }
                  })();
                }}
              >
                <h3 className="text-xl font-bold text-foreground mb-4">
                  {t('Create New Team', '새 팀 만들기')}
                </h3>
                <div className="space-y-4 mb-6">
                  <div>
                    <label className="block text-sm font-medium text-foreground mb-2">
                      {t('Team Name', '팀 이름')}
                    </label>
                    <input
                      type="text"
                      value={newTeamName}
                      onChange={(e) => setNewTeamName(e.target.value)}
                      placeholder={t('Enter team name', '팀 이름 입력')}
                      className="w-full px-4 py-3 rounded-lg border border-border focus:outline-none focus:ring-2 focus:ring-accent-blue"
                    />
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {t(
                      'After creating, use the invite code on this screen to add friends (they must leave any old team first).',
                      '생성 후 초대 코드로 친구를 추가하세요. (기존 팀에서 나와야 할 수 있습니다.)'
                    )}
                  </p>
                </div>
                <div className="flex gap-3">
                  <button
                    type="button"
                    onClick={() => setShowTeamModal(false)}
                    className="flex-1 bg-muted text-foreground py-3 rounded-lg font-medium"
                  >
                    {t('Cancel', '취소')}
                  </button>
                  <button
                    type="button"
                    disabled={creatingTeam || !userId || !newTeamName.trim()}
                    onClick={async () => {
                      if (!userId) return;
                      setCreatingTeam(true);
                      try {
                        const { inviteCode } = await createTeam(userId, newTeamName.trim());
                        toast.success(
                          t('Team created!', '팀이 만들어졌습니다!') +
                            (inviteCode ? ` Code: ${inviteCode}` : '')
                        );
                        setShowTeamModal(false);
                        await refreshTeam();
                      } catch (err: unknown) {
                        toast.error(actionErrorMessage(err, t, t('Could not create team', '팀을 만들 수 없습니다')));
                      } finally {
                        setCreatingTeam(false);
                      }
                    }}
                    className="flex-1 bg-accent-blue text-accent-blue-foreground py-3 rounded-lg font-medium hover:bg-accent-blue/90 disabled:opacity-50 inline-flex items-center justify-center gap-2"
                  >
                    {creatingTeam ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                    {t('Create', '만들기')}
                  </button>
                </div>
              </motion.div>
            </div>
          )}
        </div>
      </div>
    );
  }

  if (gameMode === 'results') {
  const percentage = Math.round((score / activeQuestions.length) * 100);
  const isPerfect = score === activeQuestions.length;
 
  return (
    <div className="size-full flex overflow-y-auto p-6 bg-gradient-to-b from-accent-gold-soft to-muted/30">
      <motion.div
        initial={{ opacity: 0, scale: 0.9 }}
        animate={{ opacity: 1, scale: 1 }}
        className="m-auto w-full max-w-md text-center"
      >
        {/* Trophy emoji */}
        <motion.div
          initial={{ scale: 0 }}
          animate={{ scale: 1 }}
          transition={{ delay: 0.2, type: 'spring' }}
          className="text-8xl mb-4"
        >
          {isPerfect ? '🏆' : percentage >= 80 ? '🎉' : percentage >= 60 ? '👍' : '💪'}
        </motion.div>
 
        <h2 className="text-3xl font-bold text-foreground mb-4">
          {isPerfect
            ? t('Perfect Round!', '퍼펙트 라운드!')
            : percentage >= 80
            ? t('Excellent!', '훌륭해요!')
            : percentage >= 60
            ? t('Good Job!', '잘했어요!')
            : t('Keep Practicing!', '계속 연습하세요!')}
        </h2>
 
        {/* Score card */}
        <div className="bg-card rounded-2xl border border-border p-6 mb-4 shadow-sm">
          <div className="text-5xl font-bold text-accent-purple mb-1">
            {score}/{activeQuestions.length}
          </div>
          <p className="text-muted-foreground text-sm">
            {percentage}% {t('correct', '정답')}
          </p>
        </div>
 
        {/* XP / submitting */}
        {submittingResult ? (
          <div className="bg-card rounded-2xl border border-border p-4 mb-4 flex items-center justify-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="w-4 h-4 animate-spin" />
            {t('Saving your result…', '결과 저장 중…')}
          </div>
        ) : xpEarned != null ? (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.15 }}
            className="bg-accent-gold-soft border border-accent-gold/40 rounded-2xl p-4 mb-4"
          >
            <div className="flex items-center justify-center gap-2 text-accent-gold font-semibold text-lg">
              <Trophy className="w-5 h-5 text-accent-gold" />
              +{xpEarned} XP {t('earned', '획득')}
            </div>
            {isPerfect && (
              <p className="text-xs text-accent-gold mt-1">
                {t('Perfect round bonus included!', '퍼펙트 라운드 보너스 포함!')}
              </p>
            )}
          </motion.div>
        ) : null}
 
        {/* Quests this game advanced (task 076) */}
        {questUpdates.length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.2 }}
            className="bg-card border border-border rounded-2xl p-4 mb-4 text-left"
          >
            <p className="text-sm font-semibold text-foreground mb-2 flex items-center gap-1.5">
              <Target className="w-4 h-4 text-accent-gold" />
              {t('Quest progress', '퀘스트 진행도')}
            </p>
            <ul className="space-y-1.5">
              {questUpdates.map((q) => (
                <li key={q.questId} className="flex items-center justify-between gap-3 text-sm">
                  <span className="min-w-0 break-words text-foreground">{q.title}</span>
                  <span className={`shrink-0 font-medium ${q.completed ? 'text-accent-green' : 'text-muted-foreground'}`}>
                    {Math.min(q.progress, q.goal)}/{q.goal}
                    {q.justCompleted ? ` ✓ +${q.xpReward} XP` : q.completed ? ' ✓' : ''}
                  </span>
                </li>
              ))}
            </ul>
            <button
              type="button"
              onClick={() => {
                setGameMode('menu');
                setHighlightQuestId(null);
                setView('quests');
              }}
              className="mt-3 text-xs font-semibold text-primary hover:text-primary/80"
            >
              {t('See all quests', '모든 퀘스트 보기')}
            </button>
          </motion.div>
        )}

        {/* New badges */}
        {(newBadges ?? []).length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.25 }}
            className="bg-accent-blue-soft border border-accent-blue/40 rounded-2xl p-4 mb-4 text-left"
          >
            <p className="text-sm font-semibold text-accent-blue mb-3 text-center">
              🎖️ {t('New Badge Unlocked!', '새 배지 획득!')}
            </p>
            <div className="flex flex-wrap gap-2 justify-center">
              {(newBadges ?? []).map((badge) => (
                <div
                  key={badge.id}
                  className="flex items-center gap-2 bg-card border border-accent-blue/40 rounded-full px-3 py-1.5"
                >
                  <span className="text-lg leading-none">{badge.icon ?? '🏅'}</span>
                  <div>
                    <p className="text-xs font-semibold text-foreground">{badge.name}</p>
                    {badge.description && (
                      <p className="text-[10px] text-muted-foreground">{badge.description}</p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </motion.div>
        )}
 
        {/* Action buttons */}
        <div className="flex gap-4">
          <button
            type="button"
            onClick={resetGame}
            className="flex-1 bg-muted text-foreground py-4 rounded-lg font-medium hover:bg-muted-foreground/30 flex items-center justify-center gap-2 transition-colors"
          >
            <RotateCcw className="w-5 h-5" />
            {t('Back to Menu', '메뉴로')}
          </button>
          <button
            type="button"
            onClick={() => {
              setXpEarned(null);
              setNewBadges([]);
              startSoloGame(soloGameType);
            }}
            className="flex-1 bg-accent-purple text-accent-purple-foreground py-4 rounded-lg font-medium hover:bg-accent-purple/90 transition-colors"
          >
            {t('Play Again', '다시 하기')}
          </button>
        </div>
      </motion.div>
    </div>
  );
}

  return (
    <div className="size-full flex items-center justify-center p-6 bg-gradient-to-b from-accent-purple-soft to-muted/30">
      <div className="w-full max-w-md">
        <div className="mb-6 flex items-center justify-between">
          <button
            onClick={resetGame}
            className="text-muted-foreground hover:text-foreground"
          >
            ← {t('Back', '뒤로')}
          </button>
          <div className="text-sm text-muted-foreground">
            {t('Question', '문제')} {currentQuestion + 1}/{activeQuestions.length}
          </div>
          <div className="flex items-center gap-2 text-sm font-medium text-accent-purple">
            <Trophy className="w-4 h-4" />
            <span>{t('Score', '점수')}: {score}</span>
          </div>
        </div>
        <div className="mb-3 text-center">
          <span className="inline-block rounded-full bg-muted px-3 py-1 text-xs font-medium text-foreground">
            {t('Learning:', '배우는 언어:')} {quizTarget}
          </span>
        </div>

        <div className="bg-gradient-to-r from-accent-purple to-accent-blue rounded-2xl p-8 mb-6 text-center shadow-md">
          <p className="text-accent-purple-foreground/80 text-sm mb-2">
            {soloGameType === 'grammar'
              ? t('Pick the best grammar option', '가장 알맞은 문법을 고르세요')
              : soloGameType === 'pronunciation'
                ? t('Choose the best pronunciation answer', '가장 알맞은 발음 답을 고르세요')
                : t('Translate this word', '이 단어를 번역하세요')}
          </p>
          <h3 className="text-4xl font-bold text-accent-purple-foreground mb-4">
            {question.prompt}
          </h3>
          {question.hint ? <p className="text-accent-purple-foreground/80 text-xs">{question.hint}</p> : null}
        </div>

        <div className="space-y-3">
          <AnimatePresence mode="wait">
            {question.options.map((option, index) => {
              const isSelected = selectedAnswer === option;
              const isCorrect = option === question.answer;
              const showCorrect = showFeedback && isCorrect;
              const showWrong = showFeedback && isSelected && !isCorrect;

              return (
                <motion.button
                  key={option}
                  initial={{ opacity: 0, x: -20 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: index * 0.1 }}
                  onClick={() => !showFeedback && handleAnswer(option)}
                  disabled={showFeedback}
                  className={`w-full p-4 rounded-xl font-medium text-left transition-all ${
                    showCorrect
                      ? 'bg-accent-green text-accent-green-foreground'
                      : showWrong
                      ? 'bg-destructive text-destructive-foreground'
                      : 'bg-card text-foreground hover:bg-accent-purple-soft border border-border'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span>{option}</span>
                    {showCorrect && <span>✓</span>}
                    {showWrong && <span>✗</span>}
                  </div>
                </motion.button>
              );
            })}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}

function friendRowToChallengePartner(friend: FriendRow): ChallengePartner {
  const first = String(friend.firstName || '').trim();
  const last = String(friend.lastName || '').trim();
  const name = `${first} ${last}`.trim() || 'Partner';
  const seed = Number(friend.id) || 0;
  const avatarPool = ['👤', '🦊', '🐱', '🐼', '🐯', '🐻', '🐰', '🐨'];
  return {
    id: String(friend.id),
    name,
    level: 'Partner',
    avatar: avatarPool[Math.abs(seed) % avatarPool.length],
  };
}
