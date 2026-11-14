import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { AlertCircle, BookOpen } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { Alert, AlertDescription } from '../ui/alert';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Card, CardContent } from '../ui/card';
import { Skeleton } from '../ui/skeleton';
import { ToggleGroup, ToggleGroupItem } from '../ui/toggle-group';
import { languageLabel } from '../dashboard/profileSummary';
import { listTutorVocabulary, type TutorVocabularyItem } from '../../../api/tutor';
import { formatLastSeen, seenLabel } from './summaryDisplay';

type Filter = 'all' | 'learning' | 'mastered';
const PARAM: Record<Filter, boolean | undefined> = { all: undefined, learning: false, mastered: true };

export function TutorVocabulary() {
  const { t, language } = useLanguage();
  const [filter, setFilter] = useState<Filter>('all');
  const [items, setItems] = useState<TutorVocabularyItem[] | null>(null);
  const [error, setError] = useState(false);

  const load = useCallback(async (f: Filter, isCurrent: () => boolean) => {
    setItems(null);
    setError(false);
    try {
      const res = await listTutorVocabulary(PARAM[f]);
      if (isCurrent()) setItems(Array.isArray(res) ? res : []);
    } catch {
      if (isCurrent()) setError(true);
    }
  }, []);

  useEffect(() => {
    let current = true;
    void load(filter, () => current);
    return () => { current = false; };
  }, [filter, load]);

  const retry = () => {
    void load(filter, () => true);
  };

  return (
    <div className="mx-auto w-full max-w-3xl space-y-4 px-4 py-4 sm:py-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">{t('Vocabulary', '단어장')}</h1>
        <ToggleGroup
          type="single"
          variant="outline"
          value={filter}
          onValueChange={(v) => { if (v) setFilter(v as Filter); }}
          aria-label={t('Filter words', '단어 필터')}
        >
          <ToggleGroupItem value="all">{t('All', '전체')}</ToggleGroupItem>
          <ToggleGroupItem value="learning">{t('Learning', '학습 중')}</ToggleGroupItem>
          <ToggleGroupItem value="mastered">{t('Mastered', '완료')}</ToggleGroupItem>
        </ToggleGroup>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertCircle aria-hidden />
          <AlertDescription className="flex flex-wrap items-center justify-between gap-2 text-destructive">
            <p className="break-keep">{t("We couldn't load your vocabulary.", '단어장을 불러오지 못했어요.')}</p>
            <Button type="button" variant="outline" size="sm" onClick={retry}>{t('Try again', '다시 시도')}</Button>
          </AlertDescription>
        </Alert>
      )}

      {!error && items === null && (
        <div role="status" aria-label={t('Loading vocabulary', '단어장을 불러오는 중')} className="space-y-2">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
        </div>
      )}

      {!error && items && items.length === 0 && (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
            <BookOpen className="h-10 w-10 text-muted-foreground" aria-hidden />
            <p className="max-w-sm text-sm text-muted-foreground break-keep">
              {filter === 'all'
                ? t('No words yet. Chat with your AI tutor and new words will show up here.', '아직 단어가 없어요. AI 튜터와 대화하면 새 단어가 여기에 쌓여요.')
                : filter === 'mastered'
                  ? t('No mastered words yet. Keep practicing!', '아직 완료한 단어가 없어요. 계속 연습해 보세요!')
                  : t('No words in progress right now.', '학습 중인 단어가 없어요.')}
            </p>
            <Button asChild><Link to="/tutor">{t('Go to AI Tutor', 'AI 튜터로 가기')}</Link></Button>
          </CardContent>
        </Card>
      )}

      {!error && items && items.length > 0 && (
        <ul className="space-y-2">
          {items.map((w) => {
            const date = formatLastSeen(w.lastSeenAt, language);
            return (
              <li key={`${w.language}:${w.term}`}>
                <Card>
                  <CardContent className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 py-3">
                    <div className="min-w-0">
                      <p className="text-lg font-medium break-words">{w.term}</p>
                      <p className="text-muted-foreground break-words">{w.translation}</p>
                    </div>
                    <div className="flex flex-col items-start gap-1 text-sm text-muted-foreground sm:items-end">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="outline">{languageLabel(w.language, t) ?? w.language}</Badge>
                        <Badge variant={w.mastered ? 'default' : 'secondary'}>
                          {w.mastered ? t('Mastered', '완료') : t('Learning', '학습 중')}
                        </Badge>
                      </div>
                      <span>
                        {seenLabel(w.timesSeen, t)}
                        {date && ` · ${t('last seen', '마지막')} ${date}`}
                      </span>
                    </div>
                  </CardContent>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
