import { Loader2, Mic, Square } from 'lucide-react';
import { useId } from 'react';
import { useLanguage } from '../../../context/LanguageContext';
import { Button } from '../../ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '../../ui/tooltip';
import { cn } from '../../ui/utils';
import { MicNoticeDialog } from './MicNoticeDialog';
import { PRESS_CLASS } from '../../motion/motionPresets';
import { VOICE_LABELS, VOICE_MESSAGES } from './voiceMessages';
import type { TutorVoice } from './useTutorVoice';

// The mic for TutorComposer's `leadingControls` slot (task 037, D6KELE-31; voice.md → Behavior).
// Tap to start, tap again or stop talking to send. A native <button>, so Enter/Space toggle it.
// The status line ("Listening…", live text, messages) floats above the composer.
export function MicButton({ voice, className }: { voice: TutorVoice; className?: string }) {
  const { t } = useLanguage();
  const statusId = useId();
  const blockedText = voice.micBlocked ? t(...VOICE_MESSAGES[voice.micBlocked]) : null;
  const label = voice.listening ? t(...VOICE_LABELS.micStop) : t(...VOICE_LABELS.micStart);

  const messageText = voice.message ? t(...VOICE_MESSAGES[voice.message]) : null;
  const showStatus = voice.listening || messageText !== null;

  const button = (
    <Button
      type="button"
      size="icon"
      variant={voice.listening ? 'default' : 'outline'}
      className={cn('relative rounded-full', PRESS_CLASS)}
      aria-pressed={voice.listening}
      aria-label={label}
      aria-describedby={statusId}
      disabled={voice.micDisabled && !voice.listening}
      onClick={voice.toggleMic}
    >
      {voice.phase === 'sending' ? <Loader2 className="animate-spin" aria-hidden /> : voice.listening ? <Square aria-hidden /> : <Mic aria-hidden />}
    </Button>
  );

  return (
    <div className={cn('relative shrink-0', className)}>
      {/* Listening cue (task 052, D4): a ring ripples out behind the solid button; a static ring with
          reduced motion. Decorative: the Stop icon, aria-pressed and "Listening…" carry the state. */}
      {voice.listening ? (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-0 top-0 size-9 rounded-full border-2 border-primary motion-safe:animate-ping"
        />
      ) : null}
      {blockedText ? (
        // A disabled button gets no pointer or focus events: the wrapper carries the explanation
        // (tooltip on hover/focus; a tap shows it in the status line, since phones have no hover).
        <Tooltip>
          <TooltipTrigger asChild>
            <span
              tabIndex={0}
              className="inline-flex rounded-full outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
              onClick={voice.explainBlocked}
            >
              {button}
            </span>
          </TooltipTrigger>
          <TooltipContent className="max-w-64 break-keep">{blockedText}</TooltipContent>
        </Tooltip>
      ) : (
        button
      )}

      <div
        id={statusId}
        role="status"
        aria-live="polite"
        className={cn(
          'absolute bottom-full left-0 z-10 mb-2 w-max max-w-[min(20rem,calc(100vw-2rem))] rounded-lg border bg-popover px-3 py-2 text-sm text-popover-foreground shadow-md break-keep',
          !showStatus && 'sr-only',
        )}
      >
        {voice.listening ? (
          <>
            <span className="flex items-center gap-1.5 text-xs font-medium text-primary">
              <span className="size-2 rounded-full bg-primary animate-pulse motion-reduce:animate-none" aria-hidden />
              {t(...VOICE_LABELS.listening)}
            </span>
            {voice.interim && <span className="mt-0.5 block italic">{voice.interim}</span>}
          </>
        ) : (
          (messageText ?? blockedText)
        )}
      </div>

      <MicNoticeDialog voice={voice} />
    </div>
  );
}
