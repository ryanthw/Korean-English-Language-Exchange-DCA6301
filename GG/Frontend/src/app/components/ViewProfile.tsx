import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { ArrowRight, BookOpen, Gamepad2, Lock, Mic, Target } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { genderLabel } from '../constants/genderLabels';
import { UserAvatar } from './UserAvatar';
import { Skeleton } from './ui/skeleton';
import { ErrorBanner } from './ui/error-banner';
import { friendlyLoadError } from '@/lib/loadError';
import {
  fetchUserAccount,
  fetchUserProfilePayload,
  fetchUserGameStats,
} from '@/api/profileApi';
import { fetchUserInterestNames } from '@/api/matchmakingProfileApi';

// ─── Types ────────────────────────────────────────────────────────────────────

interface InfoCardProps {
  label: string;
  value: string | number | null | undefined;
  /** Small line under the value, e.g. a privacy hint. */
  note?: string;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function InfoCard({ label, value, note }: InfoCardProps) {
  if (value === '' || value === null || value === undefined) return null;
  return (
    <div className="rounded-lg border border-border bg-muted/30 px-3 py-2">
      <p className="text-xs text-muted-foreground mb-0.5">{label}</p>
      <p className="text-sm font-medium text-foreground">{String(value)}</p>
      {note ? (
        <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
          <Lock className="h-3 w-3 shrink-0" aria-hidden />
          {note}
        </p>
      ) : null}
    </div>
  );
}

// ─── Component ────────────────────────────────────────────────────────────────

export function ViewProfile() {
  const navigate = useNavigate();
  const { userId } = useAuth();
  const { t } = useLanguage();

  const tRef = useRef(t);
  tRef.current = t;
  const [dataLoaded, setDataLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [profileImage, setProfileImage] = useState<string | null>(null);
  const [showLogoutModal, setShowLogoutModal] = useState(false);

  // Account
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');

  // Profile
  const [nativeLanguage, setNativeLanguage] = useState('');
  const [targetLanguage, setTargetLanguage] = useState('');
  const [targetLanguageProficiency, setTargetLanguageProficiency] = useState('');
  const [age, setAge] = useState<string | number>('');
  const [gender, setGender] = useState('');
  // undefined = no profile loaded (card hidden); null = no preference.
  const [preferredPartnerGender, setPreferredPartnerGender] = useState<string | null | undefined>(undefined);
  const [profession, setProfession] = useState('');
  const [mbti, setMbti] = useState('');
  const [zodiac, setZodiac] = useState('');
  const [defaultTimeZone, setDefaultTimeZone] = useState('');
  const [visibility, setVisibility] = useState('');
  const [learningGoal, setLearningGoal] = useState('');
  const [communicationStyle, setCommunicationStyle] = useState('');
  const [commitmentLevel, setCommitmentLevel] = useState<number | null>(null);
  const [bio, setBio] = useState('');
  const [interests, setInterests] = useState<string[]>([]);
  const [gameStats, setGameStats] = useState<{
    gamesPlayed: number;
    termMatching: number;
    grammarQuiz: number;
    pronunciation: number;
    perfectRounds: number;
  } | null>(null);

  useEffect(() => {
    if (!userId) return;

    const loadAll = async () => {
      setDataLoaded(false);
      setLoadError(null);
      try {
        const [account, profileRow, statsRes, interestNames] = await Promise.all([
          fetchUserAccount(userId),
          fetchUserProfilePayload(userId),
          fetchUserGameStats(userId),
          fetchUserInterestNames(userId).catch(() => [] as string[]),
        ]);
        // profileApi returns null instead of throwing, so a null account/stats is a failed load (task 056).
        if (!account) throw new Error('account load failed');

        if (account) {
          setFirstName(account.firstName || '');
          setLastName(account.lastName || '');
          setEmail(account.email || '');
          setProfileImage(account.profileImage ?? null);
        }

        if (profileRow && profileRow.id != null) {
          setNativeLanguage(profileRow.native_language || '');
          setTargetLanguage(profileRow.target_language || '');
          setTargetLanguageProficiency(profileRow.target_language_proficiency || '');
          setAge(profileRow.age ?? '');
          setGender(profileRow.gender || '');
          setPreferredPartnerGender(profileRow.preferred_partner_gender || null);
          setProfession(profileRow.profession || '');
          setMbti(profileRow.mbti || '');
          setZodiac(profileRow.zodiac || '');
          setDefaultTimeZone(profileRow.default_time_zone || '');
          setVisibility(profileRow.visibility || '');
          setLearningGoal(profileRow.learning_goal || '');
          setCommunicationStyle(profileRow.communication_style || '');
          setBio(profileRow.bio != null ? String(profileRow.bio) : '');
          if (profileRow.commitment_level != null) {
            setCommitmentLevel(Number(profileRow.commitment_level));
          }
        }

        setGameStats(
          statsRes?.gameActivity
            ? {
                gamesPlayed: statsRes.gameActivity.gamesPlayed || 0,
                termMatching: statsRes.gameActivity.termMatching || 0,
                grammarQuiz: statsRes.gameActivity.grammarQuiz || 0,
                pronunciation: statsRes.gameActivity.pronunciation || 0,
                perfectRounds: statsRes.gameActivity.perfectRounds || 0,
              }
            : null
        );

        setInterests(interestNames.length ? [...interestNames] : []);
      } catch (err) {
        setLoadError(friendlyLoadError(err, tRef.current, tRef.current("We couldn't load your profile.", '프로필을 불러오지 못했어요.')));
      } finally {
        setDataLoaded(true);
      }
    };

    loadAll();
  }, [userId, reloadKey]);

  const handleLogout = () => navigate('/login');

  // ── Loading state ──────────────────────────────────────────────────────────

  if (!dataLoaded) {
    return (
      <div
        className="max-w-2xl mx-auto p-6 space-y-4"
        role="status"
        aria-busy="true"
        aria-label={t('Loading profile…', '프로필 불러오는 중…')}
      >
        <div className="flex items-center gap-4">
          <Skeleton className="size-20 shrink-0 rounded-full" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-5 w-40 max-w-full" />
            <Skeleton className="h-4 w-28" />
          </div>
        </div>
        <Skeleton className="h-24 w-full rounded-2xl" />
        <Skeleton className="h-32 w-full rounded-2xl" />
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="max-w-md mx-auto p-6">
        <ErrorBanner message={loadError} onRetry={() => setReloadKey((k) => k + 1)} />
      </div>
    );
  }

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <div className="flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        <div className="bg-card rounded-2xl border border-border p-5 space-y-5">

          {/* ── Avatar + Name ── */}
          <div className="flex flex-col items-center text-center gap-2">
            <UserAvatar
              seed={userId ?? `${firstName}-${lastName}`}
              name={`${firstName} ${lastName}`.trim() || 'You'}
              profileImage={profileImage}
              nativeLanguage={nativeLanguage}
              size="2xl"
              className="border-2 border-border shadow-sm"
            />
            <div>
              <h1 className="text-lg font-semibold text-foreground">
                {firstName} {lastName}
              </h1>
              {email && <p className="text-sm text-muted-foreground">{email}</p>}
              {visibility && (
                <span
                  className={`mt-1 inline-block rounded-full px-3 py-0.5 text-xs font-medium ${
                    visibility === 'Show'
                      ? 'bg-success-soft text-success'
                      : 'bg-muted text-foreground'
                  }`}
                >
                  {visibility === 'Show'
                    ? `🌐 ${t('Public Profile', '공개 프로필')}`
                    : `🔒 ${t('Private Profile', '비공개 프로필')}`}
                </span>
              )}
            </div>
          </div>

          {/* ── Languages ── */}
          <div>
            <p className="text-sm font-semibold text-foreground mb-2">{t('Languages', '언어')}</p>
            <div className="grid grid-cols-2 gap-2">
              <InfoCard label={t('Native Language', '모국어')} value={nativeLanguage} />
              <InfoCard label={t('Target Language', '배우는 언어')} value={targetLanguage} />
              <InfoCard label={t('Proficiency Level', '레벨')} value={targetLanguageProficiency} />
            </div>
          </div>

          {/* ── About ── */}
          <div>
            <p className="text-sm font-semibold text-foreground mb-2">{t('About', '소개')}</p>
            <div className="grid grid-cols-2 gap-2">
              <InfoCard label={t('Age', '나이')} value={age} />
              <InfoCard label={t('Gender', '성별')} value={gender ? genderLabel(gender, t) : ''} />
              <InfoCard label={t('Profession', '직업')} value={profession} />
              <InfoCard label="MBTI" value={mbti} />
              <InfoCard label={t('Zodiac', '별자리')} value={zodiac} />
            </div>
            {preferredPartnerGender !== undefined && (
              <div className="mt-2">
                <InfoCard
                  label={t('Preferred partner gender', '선호하는 파트너 성별')}
                  value={
                    preferredPartnerGender
                      ? genderLabel(preferredPartnerGender, t)
                      : t('No preference', '선호 없음')
                  }
                  note={t('Only you can see this', '나만 볼 수 있음')}
                />
              </div>
            )}
          </div>

          {/* ── Bio ── */}
          {bio && (
            <div>
              <p className="text-sm font-semibold text-foreground mb-2">{t('Bio', '자기소개')}</p>
              <p className="text-sm text-foreground rounded-lg border border-border bg-muted/30 px-3 py-2">
                {bio}
              </p>
            </div>
          )}

          {/* ── Learning Style ── */}
          <div>
            <p className="text-sm font-semibold text-foreground mb-2">{t('Learning Style', '학습 스타일')}</p>
            <div className="grid grid-cols-2 gap-2">
              <InfoCard label={t('Learning Goal', '학습 목표')} value={learningGoal} />
              <InfoCard label={t('Communication Style', '소통 방식')} value={communicationStyle} />
              <InfoCard label={t('Time Zone', '시간대')} value={defaultTimeZone} />
            </div>
            {commitmentLevel != null && (
              <div className="mt-2 rounded-lg border border-border bg-muted/30 px-3 py-2">
                <p className="text-xs text-muted-foreground mb-1">{t('Commitment Level', '헌신도')}</p>
                <div className="flex items-center gap-1">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <span
                      key={n}
                      className={`text-xl ${n <= commitmentLevel ? 'text-accent-gold' : 'text-muted-foreground/30'}`}
                    >
                      ★
                    </span>
                  ))}
                  <span className="ml-1 text-xs text-muted-foreground">
                    {commitmentLevel <= 2
                      ? t('Casual', '캐주얼')
                      : commitmentLevel >= 4
                      ? t('Very committed', '매우 헌신적')
                      : t('Moderate', '보통')}
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* ── Game Stats ── */}
          <button
            type="button"
            onClick={() => navigate(userId ? `/games/profile/${userId}?from=profile` : '/games/profile?from=profile')}
            className="block w-full text-left rounded-xl border border-border bg-muted/30 p-3 hover:border-accent-blue/40 hover:bg-muted transition-colors"
          >
            <div className="flex items-center justify-between mb-3">
              <p className="text-sm font-bold text-foreground">
                {t('Games profile', '게임 프로필')}
              </p>
              <ArrowRight className="h-4 w-4 text-accent-blue" />
            </div>
            {gameStats ? (
              <div className="grid grid-cols-4 gap-1.5">
                <div className="flex flex-col justify-between rounded-lg bg-card p-2 ring-1 ring-border">
                  <div className="flex items-center gap-1 text-[9px] font-semibold uppercase tracking-wider text-muted-foreground">
                    <Gamepad2 className="h-3 w-3" />
                    {t('Perfect Games', '퍼펙트 게임')}
                  </div>
                  <div className="mt-0.5 text-sm font-bold text-foreground">
                    {gameStats.perfectRounds}
                  </div>
                </div>
                <div className="flex flex-col justify-between rounded-lg bg-card p-2 ring-1 ring-border">
                  <div className="flex items-center gap-1 text-[9px] font-semibold uppercase tracking-wider text-muted-foreground">
                    <BookOpen className="h-3 w-3" />
                    {t('Terms', '단어')}
                  </div>
                  <div className="mt-0.5 text-sm font-bold text-foreground">{gameStats.termMatching}</div>
                </div>
                <div className="flex flex-col justify-between rounded-lg bg-card p-2 ring-1 ring-border">
                  <div className="flex items-center gap-1 text-[9px] font-semibold uppercase tracking-wider text-muted-foreground">
                    <Target className="h-3 w-3" />
                    {t('Grammar', '문법')}
                  </div>
                  <div className="mt-0.5 text-sm font-bold text-foreground">{gameStats.grammarQuiz}</div>
                </div>
                <div className="flex flex-col justify-between rounded-lg bg-card p-2 ring-1 ring-border">
                  <div className="flex items-center gap-1 text-[9px] font-semibold uppercase tracking-wider text-muted-foreground">
                    <Mic className="h-3 w-3" />
                    {t('Pron.', '발음')}
                  </div>
                  <div className="mt-0.5 text-sm font-bold text-foreground">{gameStats.pronunciation}</div>
                </div>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">{t('No game stats yet.', '아직 게임 통계가 없습니다.')}</p>
            )}
          </button>

          {/* ── Interests ── */}
          {interests.length > 0 && (
            <div>
              <p className="text-sm font-semibold text-foreground mb-2">{t('Interests', '관심사')}</p>
              <div className="flex flex-wrap gap-2">
                {interests.map((interest, i) => (
                  <span
                    key={i}
                    className="px-4 py-2 rounded-full text-sm font-medium bg-accent-blue text-accent-blue-foreground"
                  >
                    {interest}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* ── Actions ── */}
          <div className="flex gap-3 pt-1">
            <button
              type="button"
              onClick={() => navigate('/edit-profile')}
              className="flex-1 bg-accent-blue text-accent-blue-foreground py-3 rounded-lg text-sm font-medium hover:bg-accent-blue/90 transition-colors"
            >
              {t('Edit Profile', '프로필 편집')}
            </button>
            <button
              type="button"
              onClick={() => setShowLogoutModal(true)}
              className="flex-1 py-3 rounded-lg border border-destructive/20 text-sm font-medium text-destructive hover:bg-destructive/10 transition-colors"
            >
              {t('Log Out', '로그아웃')}
            </button>
          </div>
        </div>
      </div>

      {/* ── Logout Modal ── */}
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
                onClick={handleLogout}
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