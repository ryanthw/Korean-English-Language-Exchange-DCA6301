import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { AlertCircle, UserRoundCog } from 'lucide-react';
import { toast } from 'sonner';
import { checkJournalToday, getJournalToday, saveJournalToday, type JournalEntry } from '../../../api/journalApi';
import { fetchUserProfilePayload } from '../../../api/profileApi';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { FadeIn } from '../motion/FadeIn';
import { PrivacyNoticeDialog } from '../tutor/PrivacyNoticeDialog';
import { Alert, AlertDescription } from '../ui/alert';
import { Button } from '../ui/button';
import { Skeleton } from '../ui/skeleton';
import { JournalEditor, type SaveStatus } from './JournalEditor';
import { JournalFeedback } from './JournalFeedback';
import { classifyJournalError, journalErrorCopy, type JournalErrorInfo } from './journalErrors';
import { acknowledgeJournalNotice, hasAcknowledgedJournalNotice, JOURNAL_NOTICE } from './journalPrivacy';

// /journal: write today's entry, autosave it, check it with the AI, read the feedback (task 064).
// History and entry points are tasks 065 / 066.

const AUTOSAVE_DELAY_MS = 800;

const LANGUAGE_LABEL: Record<string, [string, string]> = {
  English: ['English', '영어'],
  Korean: ['Korean', '한국어'],
};

/** "Tuesday, November 24, 2026" / "2026년 11월 24일 화요일" from the server's YYYY-MM-DD (the user's local date). */
function formatEntryDate(ymd: string, language: 'en' | 'ko'): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!m) return ymd;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return d.toLocaleDateString(language === 'ko' ? 'ko-KR' : 'en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

export function JournalPage() {
  const { t, language } = useLanguage();
  const { userId } = useAuth();

  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [date, setDate] = useState('');
  const [entry, setEntry] = useState<JournalEntry | null>(null);
  const [checksRemaining, setChecksRemaining] = useState(0);
  const [profileLanguage, setProfileLanguage] = useState<string | null>(null);
  const [profileIncomplete, setProfileIncomplete] = useState(false);

  const [content, setContent] = useState('');
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('idle');
  const [checking, setChecking] = useState(false);
  const [checkError, setCheckError] = useState<JournalErrorInfo | null>(null);
  /** The text the current feedback is for; null = unknown (the server said it's stale on load). */
  const [checkedText, setCheckedText] = useState<string | null>(null);
  const [noticeOpen, setNoticeOpen] = useState(false);
  const [focusFeedback, setFocusFeedback] = useState(false);

  const contentRef = useRef('');
  const savedRef = useRef('');
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const savingRef = useRef(false);
  const resaveRef = useRef(false);
  const checkingRef = useRef(false);
  /** Bumped by each check, so a save that was in flight can't overwrite the checked entry. */
  const generationRef = useRef(0);
  const pendingCheckRef = useRef(false);
  const feedbackHeadingRef = useRef<HTMLHeadingElement>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadFailed(false);
    try {
      const [today, profile] = await Promise.all([
        getJournalToday(),
        userId ? fetchUserProfilePayload(userId) : Promise.resolve(null),
      ]);
      const text = today.entry?.content ?? '';
      contentRef.current = text;
      savedRef.current = text;
      setContent(text);
      setDate(today.date);
      setEntry(today.entry);
      setChecksRemaining(today.checksRemaining);
      setCheckedText(today.entry?.checkedAt && !today.entry.feedbackStale ? today.entry.content : null);
      setSaveStatus('idle');
      const target = profile?.target_language?.trim() || null;
      setProfileLanguage(target);
      // A failed profile read returns null; then the server's 409 on check is the signal instead.
      const incomplete = profile !== null && !target && !today.entry;
      setProfileIncomplete(incomplete);
      if (!incomplete && !hasAcknowledgedJournalNotice(userId)) setNoticeOpen(true);
    } catch {
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    void load();
  }, [load]);

  const flushSave = useCallback(async () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const text = contentRef.current;
    // The API rejects empty text; an unchanged draft needs no request.
    if (!text.trim() || text === savedRef.current) return;
    if (savingRef.current) {
      resaveRef.current = true;
      return;
    }
    savingRef.current = true;
    const generation = generationRef.current;
    setSaveStatus('saving');
    try {
      const res = await saveJournalToday(text);
      savedRef.current = text;
      if (generation === generationRef.current) setEntry(res.entry);
      setSaveStatus(contentRef.current === text ? 'saved' : 'saving');
    } catch {
      setSaveStatus('error');
    } finally {
      savingRef.current = false;
      if (resaveRef.current) {
        resaveRef.current = false;
        void flushSave();
      }
    }
  }, []);

  // Save what's pending when leaving the page.
  useEffect(
    () => () => {
      if (timerRef.current) void flushSave();
    },
    [flushSave],
  );

  const handleChange = (value: string) => {
    contentRef.current = value;
    setContent(value);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      void flushSave();
    }, AUTOSAVE_DELAY_MS);
  };

  const runCheck = useCallback(async () => {
    if (checkingRef.current) return;
    const text = contentRef.current;
    if (!text.trim()) return;
    checkingRef.current = true;
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    generationRef.current += 1;
    setChecking(true);
    setCheckError(null);
    try {
      // Sending the text saves it first (contract), so no separate PUT is needed.
      const res = await checkJournalToday(text);
      savedRef.current = text;
      setEntry(res.entry);
      setChecksRemaining(res.checksRemaining);
      setCheckedText(text);
      setSaveStatus(contentRef.current === text ? 'saved' : 'idle');
      setFocusFeedback(true);
      if (res.xpAwarded > 0) {
        toast.success(t(`+${res.xpAwarded} XP · streak kept!`, `+${res.xpAwarded} XP · 연속 기록 유지!`));
      }
    } catch (err) {
      const info = classifyJournalError(err);
      if (info.kind === 'profile') setProfileIncomplete(true);
      else setCheckError(info);
      if (info.kind === 'rate-user') setChecksRemaining(0);
    } finally {
      checkingRef.current = false;
      setChecking(false);
    }
  }, [t]);

  const requestCheck = () => {
    if (hasAcknowledgedJournalNotice(userId)) {
      void runCheck();
    } else {
      pendingCheckRef.current = true;
      setNoticeOpen(true);
    }
  };

  // Move focus to the new feedback so screen readers read it from the top, in order.
  useEffect(() => {
    if (!focusFeedback) return;
    feedbackHeadingRef.current?.focus();
    setFocusFeedback(false);
  }, [focusFeedback]);

  const targetLanguage = entry?.targetLanguage ?? profileLanguage;
  const languageLabel = targetLanguage ? t(...(LANGUAGE_LABEL[targetLanguage] ?? [targetLanguage, targetLanguage])) : null;
  const stale =
    !!entry?.checkedAt && (checkedText === null ? entry.feedbackStale : content.trim() !== checkedText.trim());
  const errorCopy = checkError ? journalErrorCopy(checkError, t, language) : null;

  return (
    <div className="mx-auto w-full max-w-3xl space-y-4 p-4 pb-8">
      <header>
        <h1 className="text-xl font-semibold text-foreground">{t("Today's journal", '오늘의 일기')}</h1>
        {loading ? (
          <Skeleton className="mt-2 h-4 w-56" />
        ) : date ? (
          <p className="mt-1 text-sm text-muted-foreground">
            <time dateTime={date}>{formatEntryDate(date, language)}</time>
            {languageLabel ? (
              <>
                <span aria-hidden> · </span>
                <span className="sr-only">, </span>
                {t(`Writing in ${languageLabel}`, `${languageLabel}로 쓰는 중`)}
              </>
            ) : null}
          </p>
        ) : null}
      </header>

      {loading ? (
        <div className="space-y-3" role="status">
          <span className="sr-only">{t('Loading…', '불러오는 중…')}</span>
          <Skeleton className="h-40 w-full" />
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-9 w-40" />
        </div>
      ) : loadFailed ? (
        <Alert variant="destructive" role="alert">
          <AlertCircle aria-hidden />
          <AlertDescription className="flex flex-wrap items-center justify-between gap-2 text-destructive">
            <p className="min-w-0 break-keep">{t("We couldn't load your journal.", '일기를 불러오지 못했어요.')}</p>
            <Button type="button" variant="outline" size="sm" onClick={() => void load()}>
              {t('Retry', '다시 시도')}
            </Button>
          </AlertDescription>
        </Alert>
      ) : profileIncomplete ? (
        <section className="rounded-xl border bg-accent-gold-soft p-4">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-accent-gold">
            <UserRoundCog className="h-4 w-4" aria-hidden />
            {t('Complete your profile', '프로필을 완성해 주세요')}
          </h2>
          <p className="mt-1 break-keep text-sm text-foreground">
            {t(
              'Choose the language you want to practice, so we know which language to check your journal in.',
              '연습하고 싶은 언어를 선택하면 그 언어로 일기를 검사해 드려요.',
            )}
          </p>
          <Button asChild size="sm" className="mt-3">
            <Link to="/edit-profile">{t('Edit profile', '프로필 수정')}</Link>
          </Button>
        </section>
      ) : (
        <FadeIn className="space-y-4">
          {errorCopy ? (
            <Alert variant="destructive" role="alert">
              <AlertCircle aria-hidden />
              <AlertDescription className="flex flex-wrap items-center justify-between gap-2 text-destructive">
                <p className="min-w-0 break-keep">{errorCopy.message}</p>
                {errorCopy.canRetry ? (
                  <Button type="button" variant="outline" size="sm" onClick={() => void runCheck()} disabled={checking}>
                    {t('Retry', '다시 시도')}
                  </Button>
                ) : null}
              </AlertDescription>
            </Alert>
          ) : null}

          <JournalEditor
            value={content}
            onChange={handleChange}
            onBlur={() => void flushSave()}
            saveStatus={saveStatus}
            readOnly={entry ? !entry.editable : false}
            onCheck={requestCheck}
            checking={checking}
            checksRemaining={checksRemaining}
          />

          {entry?.checkedAt ? <JournalFeedback ref={feedbackHeadingRef} entry={entry} stale={stale} /> : null}
        </FadeIn>
      )}

      <PrivacyNoticeDialog
        open={noticeOpen}
        notice={JOURNAL_NOTICE}
        onAccept={() => {
          acknowledgeJournalNotice(userId);
          setNoticeOpen(false);
          if (pendingCheckRef.current) {
            pendingCheckRef.current = false;
            void runCheck();
          }
        }}
        onCancel={() => {
          pendingCheckRef.current = false;
          setNoticeOpen(false);
        }}
      />
    </div>
  );
}
