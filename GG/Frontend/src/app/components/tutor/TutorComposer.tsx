import { useRef, type KeyboardEvent, type ReactNode } from 'react';
import { Send } from 'lucide-react';
import type { TutorSendPayload } from './voiceSlots';
import { useLanguage } from '../../context/LanguageContext';
import { TUTOR_MAX_CHARS } from './tutorLimits';

// Message box. Controlled by the chat page (draft + onChange) so a failed send keeps the typed text.
// `leadingControls` is the slot for D6KELE-31's mic; `onSend` is shared with the voice path.
interface Props {
  draft: string;
  onDraftChange: (value: string) => void;
  onSend: (payload: TutorSendPayload) => void | Promise<unknown>;
  leadingControls?: ReactNode;
  /** True while a reply is pending or typing is blocked (daily limit). */
  disabled?: boolean;
  /** Explains why the box is disabled, for screen readers. */
  disabledReason?: string;
}

export function TutorComposer({ draft, onDraftChange, onSend, leadingControls, disabled, disabledReason }: Props) {
  const { t } = useLanguage();
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const trimmed = draft.trim();
  const canSend = !disabled && trimmed.length > 0 && draft.length <= TUTOR_MAX_CHARS;

  const submit = () => {
    if (!canSend) return;
    void onSend({ content: trimmed, inputMode: 'text' });
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    // Korean/Japanese IME: Enter confirms the composition, it must not send.
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit();
    }
  };

  const near = draft.length >= TUTOR_MAX_CHARS * 0.9;

  return (
    <div className="border-t border-border bg-card p-3 sm:p-4">
      <div className="flex items-end gap-2">
        {leadingControls}
        <div className="relative min-w-0 flex-1">
          <textarea
            ref={inputRef}
            value={draft}
            rows={1}
            maxLength={TUTOR_MAX_CHARS}
            onChange={(e) => onDraftChange(e.target.value)}
            onKeyDown={onKeyDown}
            readOnly={disabled}
            aria-disabled={disabled || undefined}
            aria-label={t('Message to the tutor', '튜터에게 보낼 메시지')}
            aria-describedby={disabledReason ? 'tutor-composer-reason' : undefined}
            placeholder={t('Type a message...', '메시지를 입력하세요...')}
            className="max-h-32 min-h-11 w-full resize-none rounded-2xl border border-border py-3 pl-4 pr-14 text-sm text-foreground placeholder:text-muted-foreground focus:border-transparent focus:outline-none focus:ring-2 focus:ring-accent-blue read-only:bg-muted/30"
          />
          <button
            type="button"
            onClick={submit}
            disabled={!canSend}
            className="absolute bottom-1 right-1.5 flex h-9 w-9 items-center justify-center rounded-full bg-accent-blue text-accent-blue-foreground transition-colors hover:bg-accent-blue/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-blue focus-visible:ring-offset-2 focus-visible:ring-offset-card disabled:cursor-not-allowed disabled:bg-muted-foreground/50"
            aria-label={t('Send', '보내기')}
          >
            <Send className="h-[18px] w-[18px]" aria-hidden />
          </button>
        </div>
      </div>
      <div className="mt-1 flex items-center justify-between gap-2 px-1 text-[11px] text-muted-foreground">
        <span id="tutor-composer-reason">{disabledReason ?? t("Don't share personal information.", '개인정보는 공유하지 마세요.')}</span>
        <span className={near ? 'font-medium text-accent-gold' : ''} aria-label={t(`${draft.length} of ${TUTOR_MAX_CHARS} characters`, `${TUTOR_MAX_CHARS}자 중 ${draft.length}자`)}>
          {draft.length}/{TUTOR_MAX_CHARS}
        </span>
      </div>
    </div>
  );
}
