import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { AlertCircle, MessageSquareOff, PartyPopper } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { Alert, AlertDescription } from '../ui/alert';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { Skeleton } from '../ui/skeleton';
import { languageLabel, proficiencyLabel } from '../dashboard/profileSummary';
import {
  createTutorSession,
  getTutorSession,
  type TutorMessage,
  type TutorSession,
} from '../../../api/tutor';
import {
  correctionsLine,
  feedbackTypeLabel,
  safeSummary,
  sessionTitle,
  summaryViewState,
  xpLabel,
} from './summaryDisplay';

// Shown after End session (tutor-scenarios.md 5.4) and when a completed session is reopened from history.
// TutorChat's End handler passes `{ levelUp: { from, to } }` in router state when /end reports a level
// crossed (task 072). A history click has no state. The browser keeps router state across a reload,
// so the page reads it once and then clears it, and the banner shows only once.
interface LocationState { levelUp?: { from: number; to: number } }

export function TutorSummary() {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const location = useLocation();
  const params = useParams();
  const sessionId = Number(params.sessionId);
  const [levelUp] = useState(() => (location.state as LocationState | null)?.levelUp);

  const [session, setSession] = useState<TutorSession | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<'notfound' | 'failed' | null>(null);
  const [messages, setMessages] = useState<TutorMessage[] | null>(null);
  const [showConversation, setShowConversation] = useState(false);
  const [convoLoading, setConvoLoading] = useState(false);
  const [convoError, setConvoError] = useState(false);
  const [practicing, setPracticing] = useState(false);
  const [practiceError, setPracticeError] = useState(false);

  const load = useCallback(async () => {
    if (!Number.isInteger(sessionId) || sessionId <= 0) {
      setError('notfound');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await getTutorSession(sessionId);
      setSession(res.session);
      setMessages(res.messages ?? null);
    } catch (e) {
      const status = (e as { response?: { status?: number } })?.response?.status;
      setError(status === 403 || status === 404 ? 'notfound' : 'failed');
    } finally {
      setLoading(false);
    }
  }, [sessionId]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    if ((location.state as LocationState | null)?.levelUp) {
      navigate(`${location.pathname}${location.search}`, { replace: true, state: null });
    }
  }, [location, navigate]);

  useEffect(() => {
    if (session && summaryViewState(session) === 'redirectActive') {
      navigate(`/tutor/${session.id}`, { replace: true });
    }
  }, [session, navigate]);

  const loadConversation = async () => {
    setShowConversation((v) => !v);
    if (messages || convoLoading) return;
    setConvoLoading(true);
    setConvoError(false);
    try {
      const res = await getTutorSession(sessionId);
      setMessages(res.messages ?? []);
    } catch {
      setConvoError(true);
    } finally {
      setConvoLoading(false);
    }
  };

  const practiceAgain = async () => {
    if (!session) return;
    setPracticing(true);
    setPracticeError(false);
    try {
      const res = await createTutorSession({
        scenarioId: session.scenario?.id ?? null,
        voiceEnabled: session.voiceEnabled,
        saveHistory: session.saveHistory,
      });
      navigate(`/tutor/${res.session.id}`);
    } catch {
      setPracticeError(true);
      setPracticing(false);
    }
  };

  const wrap = (children: React.ReactNode) => (
    <div className="mx-auto w-full max-w-3xl space-y-4 px-4 py-4 sm:py-6">{children}</div>
  );

  if (loading) {
    return wrap(
      <div role="status" aria-label={t('Loading your summary', '요약을 불러오는 중')} className="space-y-4">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>,
    );
  }

  if (error || !session) {
    return wrap(
      <Alert variant="destructive">
        <AlertCircle aria-hidden />
        <AlertDescription className="flex flex-wrap items-center justify-between gap-2 text-destructive">
          <p className="min-w-0 break-keep">
            {error === 'notfound'
              ? t("We couldn't find that session.", '해당 세션을 찾을 수 없어요.')
              : t("We couldn't load this summary.", '요약을 불러오지 못했어요.')}
          </p>
          <div className="flex gap-2">
            {error === 'failed' && (
              <Button type="button" variant="outline" size="sm" onClick={() => void load()}>
                {t('Try again', '다시 시도')}
              </Button>
            )}
            <Button asChild variant="outline" size="sm">
              <Link to="/tutor">{t('Back to AI Tutor', 'AI 튜터로 돌아가기')}</Link>
            </Button>
          </div>
        </AlertDescription>
      </Alert>,
    );
  }

  const view = summaryViewState(session);
  if (view === 'redirectActive') return null;

  const title = sessionTitle(session, t);

  if (view === 'abandoned') {
    return wrap(
      <Card>
        <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
          <MessageSquareOff className="h-10 w-10 text-muted-foreground" aria-hidden />
          <h1 className="text-xl font-semibold">{t('This session had no messages', '이 세션에는 메시지가 없었어요')}</h1>
          <p className="max-w-sm text-sm text-muted-foreground break-keep">
            {t('Say hello to your tutor to get a recap with new words and tips next time.', '튜터에게 인사를 건네 보세요. 다음에는 새 단어와 팁이 담긴 요약을 볼 수 있어요.')}
          </p>
          <Button asChild>
            <Link to="/tutor">{t('Back to AI Tutor', 'AI 튜터로 돌아가기')}</Link>
          </Button>
        </CardContent>
      </Card>,
    );
  }

  const s = safeSummary(session.summary)!;
  const lang = languageLabel(session.targetLanguage, t);
  const level = proficiencyLabel(session.proficiencyLevel, t);
  const xp = xpLabel(s.xpEarned ?? session.xpEarned);
  const msgCount = s.learnerMessages ?? session.messageCount;
  const canViewConversation = session.saveHistory;
  const perMessageXp = s.bonusXp !== undefined && s.xpEarned !== undefined ? s.xpEarned - s.bonusXp : undefined;
  const meta = [
    t(`${msgCount} messages`, `메시지 ${msgCount}개`),
    s.durationMinutes !== undefined ? t(`${s.durationMinutes} min`, `${s.durationMinutes}분`) : null,
  ].filter(Boolean).join(' · ');

  return wrap(
    <>
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold">{t('Session summary', '학습 요약')}</h1>
        <p className="text-muted-foreground break-keep">
          <span className="font-medium text-foreground">{title}</span>
          {[lang, level].filter(Boolean).map((x) => ` · ${x}`).join('')}
        </p>
        <p className="text-sm">
          {meta}
          {xp && <> · <span className="font-semibold">{xp}</span></>}
        </p>
        {perMessageXp !== undefined && s.bonusXp !== undefined && s.bonusXp > 0 && (
          <p className="text-xs text-muted-foreground">
            {t(`${perMessageXp} XP from messages + ${s.bonusXp} XP session bonus`, `메시지 ${perMessageXp} XP + 세션 보너스 ${s.bonusXp} XP`)}
          </p>
        )}
      </header>

      {levelUp && (
        <Alert className="border-primary motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95">
          <PartyPopper aria-hidden />
          <AlertDescription className="font-medium text-foreground">
            {t(`Level up! You reached level ${levelUp.to}.`, `레벨 업! ${levelUp.to}레벨이 되었어요.`)}
          </AlertDescription>
        </Alert>
      )}

      {!session.saveHistory && (
        <Alert>
          <AlertCircle aria-hidden />
          <AlertDescription className="break-keep">
            {t("This conversation wasn't saved. Only this recap is kept.", '이 대화는 저장되지 않았어요. 요약만 보관돼요.')}
          </AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader><CardTitle>{t(`New words (${s.newVocabulary.length})`, `새 단어 (${s.newVocabulary.length})`)}</CardTitle></CardHeader>
        <CardContent>
          {s.newVocabulary.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t('No new words this time.', '이번에는 새 단어가 없어요.')}</p>
          ) : (
            <dl className="divide-y">
              {s.newVocabulary.map((w) => (
                <div key={w.term} className="flex flex-wrap justify-between gap-x-4 gap-y-1 py-2">
                  <dt className="font-medium break-words">{w.term}</dt>
                  <dd className="text-muted-foreground break-words">{w.translation}</dd>
                </div>
              ))}
            </dl>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>{t('Your most common mistakes', '자주 한 실수')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          {s.commonMistakes.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t('No mistakes to review. Nice work!', '복습할 실수가 없어요. 잘했어요!')}</p>
          ) : (
            <ol className="space-y-4">
              {s.commonMistakes.map((m, i) => (
                <li key={i} className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline">{feedbackTypeLabel(m.type, t)}</Badge>
                    <span className="font-medium break-words">{m.pattern}</span>
                  </div>
                  <p className="break-words">
                    <del className="text-muted-foreground">{m.original}</del>
                    <span aria-hidden> → </span>
                    <span className="sr-only">{t(' corrected to ', ' 수정: ')}</span>
                    <strong>{m.suggestion}</strong>
                  </p>
                  {m.note && <p className="text-sm text-muted-foreground break-keep">{m.note}</p>}
                </li>
              ))}
            </ol>
          )}
          <p className="text-sm text-muted-foreground">{correctionsLine(s.corrections, t)}</p>
        </CardContent>
      </Card>

      {s.tips.length > 0 && (
        <Card>
          <CardHeader><CardTitle>{t('Tips for next time', '다음에 해 볼 팁')}</CardTitle></CardHeader>
          <CardContent>
            <ul className="list-disc space-y-1 pl-5 break-keep">
              {s.tips.map((tip, i) => <li key={i}>{tip}</li>)}
            </ul>
          </CardContent>
        </Card>
      )}

      {practiceError && (
        <Alert variant="destructive">
          <AlertCircle aria-hidden />
          <AlertDescription className="text-destructive break-keep">
            {t("We couldn't start a new session. Please try again in a moment.", '새 세션을 시작하지 못했어요. 잠시 후 다시 시도해 주세요.')}
          </AlertDescription>
        </Alert>
      )}

      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        <Button type="button" onClick={() => void practiceAgain()} disabled={practicing}>
          {practicing ? t('Starting…', '시작하는 중…') : t('Practice again', '다시 연습하기')}
        </Button>
        <Button asChild variant="outline"><Link to="/tutor/vocabulary">{t('View vocabulary', '단어장 보기')}</Link></Button>
        <Button asChild variant="outline"><Link to="/tutor">{t('Back to AI Tutor', 'AI 튜터로 돌아가기')}</Link></Button>
        {canViewConversation && (
          <Button type="button" variant="outline" aria-expanded={showConversation} onClick={() => void loadConversation()}>
            {showConversation ? t('Hide conversation', '대화 숨기기') : t('View conversation', '대화 보기')}
          </Button>
        )}
      </div>

      {canViewConversation && showConversation && (
        <Card>
          <CardHeader><CardTitle>{t('Conversation', '대화')}</CardTitle></CardHeader>
          <CardContent>
            {convoLoading && <Skeleton className="h-24 w-full" />}
            {convoError && (
              <p className="text-sm text-destructive">{t("We couldn't load the conversation.", '대화를 불러오지 못했어요.')}</p>
            )}
            {messages && messages.length === 0 && !convoLoading && (
              <p className="text-sm text-muted-foreground">{t('No messages to show.', '표시할 메시지가 없어요.')}</p>
            )}
            <ul className="space-y-3">
              {(messages ?? []).map((m) => (
                <li key={m.id} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                  <div className={`max-w-[85%] rounded-lg px-3 py-2 break-words ${m.role === 'user' ? 'bg-primary text-primary-foreground' : 'bg-muted'}`}>
                    <p className="sr-only">{m.role === 'user' ? t('You', '나') : t('Tutor', '튜터')}</p>
                    <p>{m.content}</p>
                    {m.role === 'user' && m.correctedText && (
                      <p className="mt-1 text-sm">
                        <span className="font-medium">{t('Correction', '교정')}: </span>{m.correctedText}
                      </p>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
    </>,
  );
}
