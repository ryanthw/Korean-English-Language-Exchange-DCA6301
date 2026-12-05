import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ArrowLeft, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import {
  endSession,
  getTutorSession,
  sendTutorMessage,
  updateSession,
  type TutorMessage,
  type TutorNewWord,
  type TutorSession,
} from '../../../api/tutor';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { Button } from '../ui/button';
import { Switch } from '../ui/switch';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '../ui/alert-dialog';
import { acknowledgeNotice, hasAcknowledgedNotice, TUTOR_NOTICE } from './privacyNotice';
import { TUTOR_PERSONA } from './persona';
import { TutorAvatar } from './TutorAvatar';
import { TutorComposer } from './TutorComposer';
import { TutorErrorBanner } from './TutorErrorBanner';
import { TutorMessageBubble } from './TutorMessageBubble';
import { TypingIndicator } from './TypingIndicator';
import { classifyTutorError, type TutorErrorInfo } from './tutorErrors';
import { sessionTitle } from './tutorHistory';
import { levelUpState } from './summaryDisplay';
import { useTutorVoiceSlots, type TutorSendPayload } from './voiceSlots';

// /tutor/:sessionId (task 041). One turn at a time: a ref guard (not just state) blocks a second
// send while a reply is pending, because two in-flight messages would read the same history.
// All voice behaviour lives behind useTutorVoiceSlots (D6KELE-31); nothing here knows about it.

type LoadState = 'loading' | 'ready' | 'not-found' | 'error';
type PageError = { info: TutorErrorInfo; retry: () => void };

export function TutorChat() {
  const { sessionId } = useParams();
  const id = /^\d+$/.test(sessionId ?? '') ? Number(sessionId) : null;
  const navigate = useNavigate();
  const { t, language } = useLanguage();
  const { userId } = useAuth();

  const [loadState, setLoadState] = useState<LoadState>('loading');
  const [session, setSession] = useState<TutorSession | null>(null);
  const [messages, setMessages] = useState<TutorMessage[]>([]);
  const [vocab, setVocab] = useState<Record<number, TutorNewWord[]>>({});
  const [draft, setDraft] = useState('');
  const [pendingText, setPendingText] = useState<string | null>(null);
  const [replyPending, setReplyPending] = useState(false);
  const pendingRef = useRef(false);
  const [error, setError] = useState<PageError | null>(null);
  // Sticky: the daily limit still applies after the banner is dismissed or a later send clears `error`.
  const [limitReached, setLimitReached] = useState(false);
  const [ending, setEnding] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [noticeShown, setNoticeShown] = useState(() => !hasAcknowledgedNotice(userId));
  const [savingHistory, setSavingHistory] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const lastFailed = useRef<TutorSendPayload | null>(null);
  // Messages that came with the session load show at once; only later tutor replies animate in (task 052).
  const loadedIds = useRef<ReadonlySet<number>>(new Set());

  const load = useCallback(async () => {
    if (id === null) {
      setLoadState('not-found');
      return;
    }
    setLoadState('loading');
    try {
      const res = await getTutorSession(id);
      setSession(res.session);
      loadedIds.current = new Set((res.messages ?? []).map((m) => m.id));
      setMessages(res.messages ?? []);
      setLoadState('ready');
    } catch (err) {
      setLoadState(classifyTutorError(err).kind === 'not-found' ? 'not-found' : 'error');
    }
  }, [id]);

  useEffect(() => {
    setVocab({});
    setError(null);
    setLimitReached(false);
    setDraft('');
    void load();
  }, [load]);

  useEffect(() => {
    endRef.current?.scrollIntoView?.({ block: 'end' });
  }, [messages, pendingText, replyPending]);

  const active = session?.status === 'active';

  // --- sending ---------------------------------------------------------------------------------
  const slotsRef = useRef<ReturnType<typeof useTutorVoiceSlots>>({});

  const send = useCallback(
    async (payload: TutorSendPayload): Promise<boolean> => {
      if (id === null || pendingRef.current || !active) return false;
      pendingRef.current = true;
      setReplyPending(true);
      setError(null);
      setPendingText(payload.content);
      try {
        const res = await sendTutorMessage(id, payload);
        setMessages((cur) => [...cur, res.userMessage, res.reply]);
        if (res.newVocabulary?.length) setVocab((cur) => ({ ...cur, [res.reply.id]: res.newVocabulary }));
        setSession((s) => (s ? { ...s, messageCount: s.messageCount + 1, xpEarned: s.xpEarned + (res.xpEarned || 0) } : s));
        if (res.xpEarned > 0) toast.success(`+${res.xpEarned} XP`);
        lastFailed.current = null;
        if (payload.inputMode === 'text') setDraft((d) => (d.trim() === payload.content ? '' : d));
        slotsRef.current.onReply?.(res.reply);
        return true;
      } catch (err) {
        const info = classifyTutorError(err);
        if (info.kind === 'not-active') {
          // Someone ended it elsewhere: show the read-only state from the server's view.
          await load();
        } else {
          lastFailed.current = payload;
          if (info.kind === 'rate-user') setLimitReached(true);
          setError({ info, retry: () => void send(payload) });
        }
        return false;
      } finally {
        pendingRef.current = false;
        setReplyPending(false);
        setPendingText(null);
      }
    },
    [id, active, load],
  );

  const slots = useTutorVoiceSlots({
    sessionId: id ?? 0,
    targetLanguage: session?.targetLanguage ?? '',
    voiceEnabled: session?.voiceEnabled ?? false,
    replyPending,
    send,
    setVoiceEnabled: (value) => setSession((s) => (s ? { ...s, voiceEnabled: value } : s)),
  });
  slotsRef.current = slots;

  // --- header actions --------------------------------------------------------------------------
  const toggleSaveHistory = async (value: boolean) => {
    if (id === null || !session || savingHistory) return;
    const previous = session.saveHistory;
    setSession({ ...session, saveHistory: value });
    setSavingHistory(true);
    try {
      const res = await updateSession(id, { saveHistory: value });
      if (res?.session) setSession((s) => (s ? { ...s, saveHistory: res.session.saveHistory } : s));
    } catch {
      setSession((s) => (s ? { ...s, saveHistory: previous } : s));
      toast.error(t("Couldn't change that setting. Please try again.", '설정을 바꾸지 못했어요. 다시 시도해 주세요.'));
    } finally {
      setSavingHistory(false);
    }
  };

  const doEnd = useCallback(async () => {
    if (id === null || ending || pendingRef.current) return;
    setEnding(true);
    setError(null);
    try {
      const res = await endSession(id);
      // The summary shows the level-up banner only from this state, so never on a reopen (task 072).
      navigate(`/tutor/${id}/summary`, { state: levelUpState(res.levelBefore, res.levelAfter) });
    } catch (err) {
      const info = classifyTutorError(err);
      if (info.kind === 'not-active') {
        navigate(`/tutor/${id}/summary`);
      } else {
        setError({ info, retry: () => void doEnd() });
      }
    } finally {
      setEnding(false);
    }
  }, [id, ending, navigate]);

  // --- render ----------------------------------------------------------------------------------
  if (loadState === 'loading') {
    return (
      <div className="flex justify-center py-16" role="status">
        <Loader2 className="h-6 w-6 animate-spin text-accent-purple" aria-hidden />
        <span className="sr-only">{t('Loading…', '불러오는 중…')}</span>
      </div>
    );
  }

  if (loadState !== 'ready' || !session) {
    return (
      <div className="mx-auto max-w-md space-y-3 p-6 text-center">
        <p className="text-sm text-foreground">
          {loadState === 'not-found'
            ? t("We couldn't find that session.", '해당 세션을 찾을 수 없어요.')
            : t("We couldn't load this session.", '이 세션을 불러오지 못했어요.')}
        </p>
        <div className="flex justify-center gap-2">
          {loadState === 'error' ? (
            <Button type="button" variant="outline" size="sm" onClick={() => void load()}>
              {t('Try again', '다시 시도')}
            </Button>
          ) : null}
          <Button asChild size="sm">
            <Link to="/tutor">{t('Back to AI Tutor', 'AI 튜터로 돌아가기')}</Link>
          </Button>
        </div>
      </div>
    );
  }

  const title = sessionTitle(session, language);
  const switchId = 'tutor-save-history';

  return (
    <div className="flex h-full min-h-0 flex-col bg-card">
      <div className="shrink-0 border-b border-border p-3">
        <div className="flex items-center gap-2">
          <Link
            to="/tutor"
            aria-label={t('Back to AI Tutor', 'AI 튜터로 돌아가기')}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-blue"
          >
            <ArrowLeft className="h-5 w-5" aria-hidden />
          </Link>
          <TutorAvatar size={32} />
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-sm font-semibold text-foreground">{t(...TUTOR_PERSONA.name)}</h1>
            <p className="truncate text-xs text-muted-foreground">{title}</p>
          </div>
        </div>
        {active ? (
          <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
            <div className="flex items-center gap-2">
              <Switch
                id={switchId}
                checked={session.saveHistory}
                disabled={savingHistory}
                onCheckedChange={(v) => void toggleSaveHistory(v)}
              />
              <label htmlFor={switchId} className="text-xs text-foreground">
                {t('Save history', '기록 저장')}
              </label>
              {slots.headerControls}
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setConfirmEnd(true)}
              disabled={ending || replyPending}
            >
              {ending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
              {t('End session', '세션 종료')}
            </Button>
          </div>
        ) : null}
      </div>

      {noticeShown && active ? (
        <div className="shrink-0 border-b border-accent-blue/20 bg-accent-blue-soft p-3 text-xs text-foreground" role="note">
          <p className="break-keep">{t(...TUTOR_NOTICE)}</p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="mt-2"
            onClick={() => {
              acknowledgeNotice(userId);
              setNoticeShown(false);
            }}
          >
            {t('I understand', '이해했어요')}
          </Button>
        </div>
      ) : null}

      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4" aria-live="polite" aria-relevant="additions">
        {messages.map((m) => (
          <TutorMessageBubble
            key={m.id}
            message={m}
            vocabulary={vocab[m.id]}
            actions={m.role === 'assistant' ? slots.bubbleActions?.(m) : undefined}
            // The saved learner message replaces the pending bubble, which already animated in.
            animateIn={m.role === 'assistant' && !loadedIds.current.has(m.id)}
          />
        ))}
        {pendingText !== null ? (
          <TutorMessageBubble message={{ role: 'user', content: pendingText, correctedText: null, feedback: [] }} sending animateIn />
        ) : null}
        {replyPending ? <TypingIndicator /> : null}
        <div ref={endRef} />
      </div>

      <div className="shrink-0">
        {error ? (
          <div className="px-3 pt-3">
            <TutorErrorBanner error={error.info} onRetry={error.retry} retrying={replyPending || ending} />
          </div>
        ) : null}

        {active ? (
          <TutorComposer
            draft={draft}
            onDraftChange={setDraft}
            onSend={send}
            leadingControls={slots.leadingControls}
            disabled={replyPending || ending || limitReached}
            disabledReason={limitReached ? t("You've reached today's practice limit.", '오늘의 연습 한도에 도달했어요.') : undefined}
          />
        ) : (
          <div className="border-t border-border bg-muted/30 p-4 text-center">
            <p className="text-sm text-foreground">{t('This session has ended.', '이 세션은 종료되었어요.')}</p>
            <Button asChild size="sm" className="mt-2">
              <Link to={`/tutor/${session.id}/summary`}>{t('View summary', '요약 보기')}</Link>
            </Button>
          </div>
        )}
      </div>

      <AlertDialog open={confirmEnd} onOpenChange={setConfirmEnd}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('End this session?', '세션을 종료할까요?')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t(
                "You'll see a summary of the session and the XP you earned.",
                '세션 요약과 획득한 XP를 볼 수 있어요.',
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('Keep practicing', '계속 연습')}</AlertDialogCancel>
            <AlertDialogAction onClick={() => void doEnd()}>{t('End session', '세션 종료')}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
