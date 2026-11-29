import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { AlertCircle, ChevronRight, Loader2, NotebookPen } from 'lucide-react';
import { toast } from 'sonner';
import { JOURNAL_PAGE_SIZE, listJournalEntries, type JournalEntrySummary } from '../../../api/journalApi';
import { useLanguage } from '../../context/LanguageContext';
import { FadeIn } from '../motion/FadeIn';
import { Alert, AlertDescription } from '../ui/alert';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Skeleton } from '../ui/skeleton';
import { appendEntries, formatEntryDateShort } from './journalDates';

// /journal/history: past entries, newest first, with "Load more" (task 065).
// Pages are keyset by entryDate: the server's nextBefore is passed back as `before`.

export function JournalHistory() {
  const { t, language } = useLanguage();

  const [entries, setEntries] = useState<JournalEntrySummary[]>([]);
  const [nextBefore, setNextBefore] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const loadingMoreRef = useRef(false);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadFailed(false);
    try {
      const page = await listJournalEntries({ limit: JOURNAL_PAGE_SIZE });
      setEntries(Array.isArray(page?.entries) ? page.entries : []);
      setNextBefore(page?.nextBefore ?? null);
    } catch {
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const loadMore = async () => {
    if (!nextBefore || loadingMoreRef.current) return;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    try {
      const page = await listJournalEntries({ before: nextBefore, limit: JOURNAL_PAGE_SIZE });
      setEntries((cur) => appendEntries(cur, Array.isArray(page?.entries) ? page.entries : []));
      setNextBefore(page?.nextBefore ?? null);
    } catch {
      toast.error(t("Couldn't load more entries.", '일기를 더 불러오지 못했어요.'));
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  };

  const correctionLabel = (n: number) =>
    n === 1 ? t('Checked · 1 correction', '검사 완료 · 교정 1개') : t(`Checked · ${n} corrections`, `검사 완료 · 교정 ${n}개`);

  return (
    <div className="mx-auto w-full max-w-3xl space-y-4 p-4 pb-8">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold text-foreground">{t('Past entries', '지난 일기')}</h1>
        <Button asChild variant="outline" size="sm">
          <Link to="/journal">
            <NotebookPen className="h-4 w-4" aria-hidden />
            {t("Today's journal", '오늘의 일기')}
          </Link>
        </Button>
      </header>

      {loading ? (
        <div className="space-y-2" role="status">
          <span className="sr-only">{t('Loading…', '불러오는 중…')}</span>
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-20 w-full rounded-xl" />
          ))}
        </div>
      ) : loadFailed ? (
        <Alert variant="destructive" role="alert">
          <AlertCircle aria-hidden />
          <AlertDescription className="flex flex-wrap items-center justify-between gap-2 text-destructive">
            <p className="min-w-0 break-keep">{t("We couldn't load your entries.", '일기 목록을 불러오지 못했어요.')}</p>
            <Button type="button" variant="outline" size="sm" onClick={() => void load()}>
              {t('Retry', '다시 시도')}
            </Button>
          </AlertDescription>
        </Alert>
      ) : entries.length === 0 ? (
        <FadeIn>
          <div className="rounded-xl border border-dashed p-6 text-center">
            <p className="break-keep text-sm text-muted-foreground">
              {t('No entries yet. Write your first one today.', '아직 일기가 없어요. 오늘 첫 일기를 써 보세요.')}
            </p>
            <Button asChild size="sm" className="mt-3">
              <Link to="/journal">{t('Write today’s entry', '오늘의 일기 쓰기')}</Link>
            </Button>
          </div>
        </FadeIn>
      ) : (
        <FadeIn className="space-y-3">
          <ul className="space-y-2">
            {entries.map((e) => (
              <li key={e.id}>
                <Link
                  to={`/journal/${e.id}`}
                  className="flex items-center gap-2 rounded-xl border bg-card p-3 text-card-foreground hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <time dateTime={e.entryDate} className="text-sm font-medium text-foreground">
                        {formatEntryDateShort(e.entryDate, language)}
                      </time>
                      <Badge variant={e.checked ? 'secondary' : 'outline'}>
                        {e.checked ? correctionLabel(e.correctionCount) : t('Not checked', '검사 안 함')}
                      </Badge>
                    </span>
                    <span className="mt-1 block break-words text-sm text-muted-foreground">{e.preview}</span>
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
          {nextBefore ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-full sm:w-auto"
              onClick={() => void loadMore()}
              disabled={loadingMore}
            >
              {loadingMore ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
              {t('Load more', '더 보기')}
            </Button>
          ) : null}
        </FadeIn>
      )}
    </div>
  );
}
