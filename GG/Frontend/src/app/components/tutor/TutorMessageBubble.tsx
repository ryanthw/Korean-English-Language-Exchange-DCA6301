import { useId, useState, type ReactNode } from 'react';
import { ChevronDown, PencilLine } from 'lucide-react';
import { motion } from 'motion/react';
import type { TutorFeedbackType, TutorMessage, TutorNewWord } from '../../../api/tutor';
import { useLanguage } from '../../context/LanguageContext';
import { DURATION_BASE, EASE_OUT } from '../motion/motionPresets';
import { useMotionSafe } from '../motion/useMotionSafe';
import { TutorAvatar } from './TutorAvatar';

// One chat bubble, in the Chat.tsx style. Learner bubbles show the corrected text with an icon and
// the word "Correction" (never colour alone, ui-spec) and an expandable feedback list.
// `actions` is the slot for D6KELE-31's replay/stop buttons on assistant messages.

const TYPE_LABEL: Record<TutorFeedbackType, [string, string]> = {
  grammar: ['Grammar', '문법'],
  vocabulary: ['Vocabulary', '어휘'],
  spelling: ['Spelling', '맞춤법'],
};

interface Props {
  message: Pick<TutorMessage, 'role' | 'content' | 'correctedText' | 'feedback'> & { id?: number | string };
  /** Assistant messages only. */
  actions?: ReactNode;
  /** New-word chips under a tutor reply. */
  vocabulary?: TutorNewWord[];
  /** Learner bubble that is still waiting for the reply. */
  sending?: boolean;
  /** Fade and slide in on mount (task 052). TutorChat sets it only for bubbles new since the page loaded. */
  animateIn?: boolean;
}

export function TutorMessageBubble({ message, actions, vocabulary, sending, animateIn }: Props) {
  const { t } = useLanguage();
  const { reduced } = useMotionSafe();
  const enter =
    animateIn && !reduced
      ? { initial: { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 }, transition: { duration: DURATION_BASE, ease: EASE_OUT } }
      : {};
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const isOwn = message.role === 'user';
  const corrected =
    isOwn && message.correctedText && message.correctedText.trim() !== message.content.trim()
      ? message.correctedText
      : null;
  const feedback = isOwn ? message.feedback ?? [] : [];

  if (!isOwn) {
    return (
      <motion.div className="flex items-end gap-2" {...enter}>
        <TutorAvatar size={28} />
        <div className="flex min-w-0 max-w-[78%] flex-col items-start gap-1">
          <div className="rounded-2xl rounded-bl-md bg-muted px-4 py-3 text-foreground">
            <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{message.content}</p>
          </div>
          {actions ? <div className="flex items-center gap-1 px-1">{actions}</div> : null}
          {vocabulary && vocabulary.length > 0 ? (
            <ul className="flex flex-wrap gap-1.5 px-1" aria-label={t('New words', '새 단어')}>
              {vocabulary.map((w) => (
                <li
                  key={w.term}
                  className="rounded-full border border-accent-purple/20 bg-accent-purple-soft px-2.5 py-0.5 text-xs text-foreground"
                >
                  <span className="font-medium">{w.term}</span>
                  <span className="text-accent-purple"> · {w.translation}</span>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </motion.div>
    );
  }

  return (
    <motion.div className="flex flex-col items-end" {...enter}>
      {/* The "sending" dim sits on the inner bubble: the enter animation writes an inline opacity on
          the motion.div, which would override an opacity class there. */}
      <div className={`max-w-[78%] rounded-2xl rounded-br-md bg-accent-blue px-4 py-3 text-accent-blue-foreground ${sending ? 'opacity-70' : ''}`}>
        {corrected ? (
          <p className="mb-1 flex items-center gap-1 text-xs font-semibold">
            <PencilLine className="h-3.5 w-3.5" aria-hidden />
            {t('Correction', '교정')}
          </p>
        ) : null}
        <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{corrected ?? message.content}</p>
        {feedback.length > 0 || corrected ? (
          <>
            <button
              type="button"
              onClick={() => setOpen((v) => !v)}
              aria-expanded={open}
              aria-controls={panelId}
              className="mt-2 flex items-center gap-1 rounded text-xs underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-blue-foreground"
            >
              <ChevronDown className={`h-3.5 w-3.5 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden />
              {t(`Feedback (${feedback.length})`, `피드백 (${feedback.length})`)}
            </button>
            {open ? (
              <div id={panelId} className="mt-2 space-y-2 rounded-lg bg-card p-3 text-card-foreground">
                {corrected ? (
                  <p className="text-xs text-muted-foreground">
                    <span className="font-medium">{t('You wrote:', '입력한 문장:')}</span>{' '}
                    <span className="break-words">{message.content}</span>
                  </p>
                ) : null}
                {feedback.map((f, i) => (
                  <div key={i} className="text-xs">
                    <p className="font-semibold text-foreground">{t(...TYPE_LABEL[f.type] ?? [f.type, f.type])}</p>
                    <p className="break-words">
                      <span className="text-muted-foreground line-through">{f.original}</span>
                      <span aria-hidden> → </span>
                      <span className="sr-only">{t(' becomes ', ' → ')}</span>
                      <span className="font-medium">{f.suggestion}</span>
                    </p>
                    {f.note ? <p className="mt-0.5 break-words text-muted-foreground">{f.note}</p> : null}
                  </div>
                ))}
              </div>
            ) : null}
          </>
        ) : null}
      </div>
      {sending ? (
        <p className="mt-1 px-1 text-[11px] text-muted-foreground">{t('Sending…', '보내는 중…')}</p>
      ) : null}
    </motion.div>
  );
}
