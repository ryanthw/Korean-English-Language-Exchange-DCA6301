import { useId } from 'react';
import { Loader2, PencilLine } from 'lucide-react';
import { MAX_JOURNAL_CHARS } from '../../../api/journalApi';
import { useLanguage } from '../../context/LanguageContext';
import { PRESS_CLASS } from '../motion/motionPresets';
import { Button } from '../ui/button';
import { Textarea } from '../ui/textarea';

// Today's entry: textarea with a live n/1000 counter, the autosave status, and the Check button
// (task 064). JournalPage owns the state and the API calls.

export type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';

interface Props {
  value: string;
  onChange: (value: string) => void;
  onBlur: () => void;
  saveStatus: SaveStatus;
  readOnly?: boolean;
  onCheck: () => void;
  checking: boolean;
  checksRemaining: number;
}

export function JournalEditor({ value, onChange, onBlur, saveStatus, readOnly, onCheck, checking, checksRemaining }: Props) {
  const { t } = useLanguage();
  const inputId = useId();
  const counterId = useId();
  const checksId = useId();
  const empty = value.trim().length === 0;
  const outOfChecks = checksRemaining <= 0;

  const statusText =
    saveStatus === 'saving'
      ? t('Saving…', '저장 중…')
      : saveStatus === 'saved'
        ? t('Saved', '저장됨')
        : saveStatus === 'error'
          ? t("Couldn't save. We'll try again when you keep writing.", '저장하지 못했어요. 계속 쓰면 다시 저장할게요.')
          : '';

  return (
    <div className="space-y-3">
      <label htmlFor={inputId} className="sr-only">
        {t("Today's entry", '오늘의 일기')}
      </label>
      <Textarea
        id={inputId}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onBlur={onBlur}
        maxLength={MAX_JOURNAL_CHARS}
        readOnly={readOnly}
        rows={8}
        aria-describedby={`${counterId} ${checksId}`}
        placeholder={t('Write a few sentences about your day…', '오늘 하루에 대해 몇 문장 써 보세요…')}
        className="min-h-40 resize-y text-base leading-relaxed"
      />
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-muted-foreground">
        {/* Announces save progress politely; empty while idle. */}
        <p role="status" aria-live="polite" className={`min-h-4 ${saveStatus === 'error' ? 'text-destructive' : ''}`}>
          {statusText}
        </p>
        <p id={counterId} className="tabular-nums">
          {value.length}/{MAX_JOURNAL_CHARS}
        </p>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <Button
          type="button"
          onClick={onCheck}
          disabled={empty || checking || outOfChecks || readOnly}
          className={`w-full sm:w-auto ${PRESS_CLASS}`}
        >
          {checking ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <PencilLine className="h-4 w-4" aria-hidden />}
          {checking ? t('Checking…', '검사 중…') : t('Check my writing', '내 글 검사하기')}
        </Button>
        <p id={checksId} className="break-keep text-sm text-muted-foreground">
          {outOfChecks
            ? t('No checks left today. Come back tomorrow!', '오늘은 검사를 모두 사용했어요. 내일 다시 와 주세요!')
            : t(
                `${checksRemaining} ${checksRemaining === 1 ? 'check' : 'checks'} left today`,
                `오늘 남은 검사 ${checksRemaining}회`,
              )}
        </p>
      </div>
    </div>
  );
}
