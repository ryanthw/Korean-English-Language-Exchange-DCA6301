import { Volume2, VolumeX } from 'lucide-react';
import { useLanguage } from '../../../context/LanguageContext';
import { Button } from '../../ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '../../ui/tooltip';
import { PRESS_CLASS } from '../../motion/motionPresets';
import { VOICE_LABELS } from './voiceMessages';
import type { TutorVoice } from './useTutorVoice';

// Mute/unmute spoken replies (task 037, D6KELE-31). Saved to the session's voiceEnabled (updateSession,
// in useTutorVoice), so it survives a reload. Disabled with an explanation when the browser
// has no voice for the target language (typing and reading still work).
export function SpeakerToggle({ voice }: { voice: TutorVoice }) {
  const { t } = useLanguage();
  const noVoice = voice.ttsAvailable === false;
  const label = noVoice ? t(...VOICE_LABELS.noVoice) : voice.voiceOn ? t(...VOICE_LABELS.speakerMute) : t(...VOICE_LABELS.speakerUnmute);
  const on = voice.voiceOn && !noVoice;

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span tabIndex={noVoice ? 0 : -1} className="inline-flex rounded-md outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className={PRESS_CLASS}
            aria-pressed={on}
            aria-label={label}
            disabled={noVoice || voice.ttsAvailable === null}
            onClick={() => void voice.setVoiceOn(!voice.voiceOn)}
          >
            {on ? <Volume2 aria-hidden /> : <VolumeX aria-hidden />}
          </Button>
        </span>
      </TooltipTrigger>
      <TooltipContent className="max-w-64 break-keep">{label}</TooltipContent>
    </Tooltip>
  );
}
