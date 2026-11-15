import { Square, Volume2 } from 'lucide-react';
import { useLanguage } from '../../../context/LanguageContext';
import { Button } from '../../ui/button';
import { VOICE_LABELS } from './voiceMessages';
import type { SpokenMessage, TutorVoice } from './useTutorVoice';

// Replay / Stop for one tutor reply, in TutorMessageBubble's `actions` slot (task 037 plan D10).
// Works even when spoken replies are muted: it's an explicit request. Hidden without a voice.
export function ReplayButton({ voice, message }: { voice: TutorVoice; message: SpokenMessage }) {
  const { t } = useLanguage();
  if (voice.ttsAvailable !== true || !message.content.trim()) return null;
  const speaking = voice.speakingId === message.id;

  return (
    <Button
      type="button"
      size="sm"
      variant="ghost"
      className="h-7 px-2 text-xs text-muted-foreground"
      aria-pressed={speaking}
      // Not while the mic is open: the reply would be picked up and end up in the learner's transcript.
      disabled={voice.listening}
      onClick={() => (speaking ? voice.stopSpeaking() : void voice.replay(message))}
    >
      {speaking ? <Square aria-hidden /> : <Volume2 aria-hidden />}
      {speaking ? t(...VOICE_LABELS.stop) : t(...VOICE_LABELS.replay)}
    </Button>
  );
}
