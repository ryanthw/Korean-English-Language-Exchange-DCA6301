import { forwardRef } from 'react';
import { History, PencilLine, Sparkles } from 'lucide-react';
import type { JournalEntry, JournalFeedbackType } from '../../../api/journalApi';
import { useLanguage } from '../../context/LanguageContext';
import { FadeIn } from '../motion/FadeIn';

// The feedback for a checked entry (task 064; task 065 reuses it read-only for past entries).
// The correction is marked with an icon and the word "Correction", never colour alone (ui-spec),
// and the DOM order is the reading order: correction → items → overall comment.

const TYPE_LABEL: Record<JournalFeedbackType, [string, string]> = {
  grammar: ['Grammar', '문법'],
  vocabulary: ['Vocabulary', '어휘'],
  spelling: ['Spelling', '맞춤법'],
};

interface Props {
  entry: Pick<JournalEntry, 'content' | 'correctedText' | 'feedback' | 'overallComment'>;
  /** The text was edited after this feedback: show a note and dim the old feedback. */
  stale?: boolean;
}

/** The heading takes focus after a check, so screen readers start reading here. */
export const JournalFeedback = forwardRef<HTMLHeadingElement, Props>(function JournalFeedback({ entry, stale }, headingRef) {
  const { t } = useLanguage();
  const feedback = entry.feedback ?? [];
  const corrected =
    entry.correctedText && entry.correctedText.trim() !== entry.content.trim() ? entry.correctedText : null;
  const allGood = !corrected && feedback.length === 0;

  return (
    <FadeIn>
      <section aria-labelledby="journal-feedback-heading" className="rounded-xl border bg-card p-4 text-card-foreground">
        <h2
          id="journal-feedback-heading"
          ref={headingRef}
          tabIndex={-1}
          className="text-base font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
        >
          {t('Feedback', '피드백')}
        </h2>

        {stale ? (
          <p className="mt-2 flex items-start gap-2 rounded-md bg-accent-gold-soft px-3 py-2 text-sm text-accent-gold">
            <History className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <span className="min-w-0 break-keep">
              {t(
                "You've edited since the last check. This feedback is for the earlier version.",
                '마지막 검사 이후에 글을 수정했어요. 아래 피드백은 이전 글에 대한 거예요.',
              )}
            </span>
          </p>
        ) : null}

        <div className={`mt-3 space-y-4 ${stale ? 'opacity-60' : ''}`}>
          {allGood ? (
            <p className="flex items-center gap-2 text-sm font-medium text-accent-green">
              <Sparkles className="h-4 w-4 shrink-0" aria-hidden />
              {t('Looks great, no corrections!', '아주 좋아요, 고칠 부분이 없어요!')}
            </p>
          ) : null}

          {corrected ? (
            <div>
              <p className="flex items-center gap-1 text-xs font-semibold text-accent-blue">
                <PencilLine className="h-3.5 w-3.5" aria-hidden />
                {t('Correction', '교정')}
              </p>
              <p className="mt-1 whitespace-pre-wrap break-words rounded-md bg-accent-blue-soft px-3 py-2 text-sm leading-relaxed text-foreground">
                {corrected}
              </p>
            </div>
          ) : null}

          {feedback.length > 0 ? (
            <ul className="space-y-3" aria-label={t(`Corrections (${feedback.length})`, `교정 (${feedback.length})`)}>
              {feedback.map((f, i) => (
                <li key={i} className="text-sm">
                  <p className="text-xs font-semibold text-muted-foreground">
                    {t(...(TYPE_LABEL[f.type] ?? [f.type, f.type]))}
                  </p>
                  <p className="break-words">
                    <span className="text-muted-foreground line-through">{f.original}</span>
                    <span aria-hidden> → </span>
                    <span className="sr-only">{t(' becomes ', ' → ')}</span>
                    <span className="font-medium">{f.suggestion}</span>
                  </p>
                  {f.note ? <p className="mt-0.5 break-words text-muted-foreground">{f.note}</p> : null}
                </li>
              ))}
            </ul>
          ) : null}

          {entry.overallComment ? (
            <div>
              <p className="text-xs font-semibold text-muted-foreground">{t('Overall', '총평')}</p>
              <p className="mt-0.5 whitespace-pre-wrap break-words text-sm">{entry.overallComment}</p>
            </div>
          ) : null}
        </div>
      </section>
    </FadeIn>
  );
});
