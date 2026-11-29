import type { ReactNode } from 'react';
import type { TutorInputMode, TutorMessage } from '../../../api/tutor';
import { MicButton } from './voice/MicButton';
import { ReplayButton } from './voice/ReplayButton';
import { SpeakerToggle } from './voice/SpeakerToggle';
import { useTutorVoice } from './voice/useTutorVoice';

// The seam for the voice UI (D6KELE-31, task 041 plan D2). TutorChat calls this hook once and
// renders whatever comes back; it contains no voice code. D6KELE-31 part 2 replaces ONLY the body
// of useTutorVoiceSlots (mic in leadingControls, speaker toggle in headerControls, replay buttons
// in bubbleActions, speaking new replies in onReply). Keep the signatures stable.

export interface TutorSendPayload {
  content: string;
  inputMode: TutorInputMode;
  speechDurationMs?: number;
}

export interface TutorVoiceContext {
  sessionId: number;
  /** 'Korean' | 'English' - data from the session, never assumed. */
  targetLanguage: string;
  voiceEnabled: boolean;
  /** True while a reply is in flight (Send is disabled). */
  replyPending: boolean;
  /** The same send the composer uses. Resolves true when the turn succeeded. */
  send: (payload: TutorSendPayload) => Promise<boolean>;
  /** Keeps the page's session.voiceEnabled in step after the voice UI saved it with updateSession. */
  setVoiceEnabled: (value: boolean) => void;
}

export interface TutorVoiceSlots {
  /** Left of the composer input (the mic). */
  leadingControls?: ReactNode;
  /** In the chat header next to Save history (the speaker toggle). */
  headerControls?: ReactNode;
  /** Under an assistant bubble (replay / stop). */
  bubbleActions?: (message: TutorMessage) => ReactNode;
  /** Called with each NEW tutor reply, never with history or the opening line. */
  onReply?: (reply: TutorMessage) => void;
}

export function useTutorVoiceSlots(context: TutorVoiceContext): TutorVoiceSlots {
  const voice = useTutorVoice(context);
  return {
    leadingControls: <MicButton voice={voice} />,
    headerControls: <SpeakerToggle voice={voice} />,
    bubbleActions: (message) => <ReplayButton voice={voice} message={message} />,
    onReply: voice.onReply,
  };
}
