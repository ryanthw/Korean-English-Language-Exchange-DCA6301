import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { AlertCircle, ArrowLeft, FileQuestion, Loader2, PencilLine, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { deleteJournalEntry, getJournalEntry, type JournalEntry } from '../../../api/journalApi';
import { readTutorError } from '../../../api/tutor';
import { useLanguage } from '../../context/LanguageContext';
import { FadeIn } from '../motion/FadeIn';
import { Alert, AlertDescription } from '../ui/alert';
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
import { Button } from '../ui/button';
import { Skeleton } from '../ui/skeleton';
import { JournalFeedback } from './JournalFeedback';
import { formatEntryDate, parseEntryId } from './journalDates';

// /journal/:id: one entry, read-only, with its saved feedback, and delete (task 065).
// Someone else's entry (403) and a missing one (404) look the same: "Entry not found".

type ViewState = 'loading' | 'ready' | 'not-found' | 'error';

const isNotFound = (err: unknown) => {
  const { status } = readTutorError(err);
  return status === 403 || status === 404;
};

export function JournalEntryView() {
  const { t, language } = useLanguage();
  const navigate = useNavigate();
  const { id: rawId } = useParams();
  const id = parseEntryId(rawId);

  const [state, setState] = useState<ViewState>(id === null ? 'not-found' : 'loading');
  const [entry, setEntry] = useState<JournalEntry | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const deletingRef = useRef(false);

  const load = useCallback(async () => {
    if (id === null) {
      setState('not-found');
      return;
    }
    setState('loading');
    try {
      const res = await getJournalEntry(id);
      if (!res?.entry) throw new Error('empty response');
      setEntry(res.entry);
      setState('ready');
    } catch (err) {
      setState(isNotFound(err) ? 'not-found' : 'error');
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  const confirmDelete = async () => {
    if (!entry || deletingRef.current) return;
    deletingRef.current = true;
    setDeleting(true);
    try {
      await deleteJournalEntry(entry.id);
      toast.success(t('Entry deleted.', '일기를 삭제했어요.'));
      navigate('/journal/history');
    } catch (err) {
      if (isNotFound(err)) {
        setConfirmOpen(false);
        setState('not-found');
      } else {
        toast.error(t("Couldn't delete that entry. Please try again.", '일기를 삭제하지 못했어요. 다시 시도해 주세요.'));
      }
    } finally {
      deletingRef.current = false;
      setDeleting(false);
    }
  };

  const backLink = (
    <Button asChild variant="ghost" size="sm" className="-ml-2">
      <Link to="/journal/history">
        <ArrowLeft className="h-4 w-4" aria-hidden />
        {t('Past entries', '지난 일기')}
      </Link>
    </Button>
  );

  return (
    <div className="mx-auto w-full max-w-3xl space-y-4 p-4 pb-8">
      {backLink}

      {state === 'loading' ? (
        <div className="space-y-3" role="status">
          <span className="sr-only">{t('Loading…', '불러오는 중…')}</span>
          <Skeleton className="h-7 w-64 max-w-full" />
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      ) : state === 'not-found' ? (
        <section className="rounded-xl border border-dashed p-6 text-center" role="alert">
          <FileQuestion className="mx-auto h-8 w-8 text-muted-foreground" aria-hidden />
          <h1 className="mt-2 text-base font-semibold text-foreground">{t('Entry not found', '일기를 찾을 수 없어요')}</h1>
          <p className="mt-1 break-keep text-sm text-muted-foreground">
            {t('It may have been deleted, or the link is wrong.', '삭제되었거나 잘못된 링크일 수 있어요.')}
          </p>
          <Button asChild size="sm" className="mt-3">
            <Link to="/journal/history">{t('Go to past entries', '지난 일기 보기')}</Link>
          </Button>
        </section>
      ) : state === 'error' || !entry ? (
        <Alert variant="destructive" role="alert">
          <AlertCircle aria-hidden />
          <AlertDescription className="flex flex-wrap items-center justify-between gap-2 text-destructive">
            <p className="min-w-0 break-keep">{t("We couldn't load this entry.", '일기를 불러오지 못했어요.')}</p>
            <Button type="button" variant="outline" size="sm" onClick={() => void load()}>
              {t('Retry', '다시 시도')}
            </Button>
          </AlertDescription>
        </Alert>
      ) : (
        <FadeIn className="space-y-4">
          <header className="flex flex-wrap items-start justify-between gap-2">
            <h1 className="min-w-0 text-xl font-semibold text-foreground">
              <time dateTime={entry.entryDate}>{formatEntryDate(entry.entryDate, language)}</time>
            </h1>
            <div className="flex flex-wrap gap-2">
              {entry.editable ? (
                <Button asChild size="sm">
                  <Link to="/journal">
                    <PencilLine className="h-4 w-4" aria-hidden />
                    {t("Edit today's entry", '오늘의 일기 수정')}
                  </Link>
                </Button>
              ) : null}
              <Button type="button" variant="outline" size="sm" onClick={() => setConfirmOpen(true)}>
                <Trash2 className="h-4 w-4" aria-hidden />
                {t('Delete', '삭제')}
              </Button>
            </div>
          </header>

          <section aria-label={t('Your entry', '내 일기')} className="rounded-xl border bg-card p-4 text-card-foreground">
            <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{entry.content}</p>
          </section>

          {entry.checkedAt ? (
            <JournalFeedback entry={entry} stale={entry.feedbackStale} />
          ) : (
            <p className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground break-keep">
              {t('Not checked yet. This entry has no feedback.', '아직 검사하지 않았어요. 이 일기에는 피드백이 없어요.')}
            </p>
          )}
        </FadeIn>
      )}

      <AlertDialog open={confirmOpen} onOpenChange={(open) => { if (!deleting) setConfirmOpen(open); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("Delete this entry? This can't be undone.", '이 일기를 삭제할까요? 되돌릴 수 없어요.')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t('The text and its feedback are deleted for good.', '글과 피드백이 완전히 삭제돼요.')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>{t('Cancel', '취소')}</AlertDialogCancel>
            <AlertDialogAction
              disabled={deleting}
              onClick={(e) => {
                // Keep the dialog open until the request finishes, so a failure can be retried.
                e.preventDefault();
                void confirmDelete();
              }}
            >
              {deleting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
              {t('Delete', '삭제')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
