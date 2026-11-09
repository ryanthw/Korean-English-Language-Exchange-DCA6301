// Pure rules for the tutor's voice controls (task 037, D6KELE-31). No React, no browser APIs, so
// they can be tested once the frontend has a test runner (plan D12).
import type { VoiceErrorCode } from '@/lib/voice';

/** Why the mic is disabled (plan D8), or null when it can be used. */
export type MicBlock = 'unsupported' | 'no-language' | 'permission-denied' | 'audio-capture' | 'network';

/** A short message shown next to the mic (copy in voiceMessages.ts). */
export type VoiceMessageKey =
  | 'didntCatch'
  | 'micError'
  | 'networkRetry'
  | 'saveFailed'
  | MicBlock;

export interface MicState {
  blocked: MicBlock | null;
  /** `network` errors in a row; a successful transcript resets it. */
  networkFailures: number;
}

/** After this many `network` errors in a row, voice input is treated as unavailable (plan D8). */
export const NETWORK_FAILURES_TO_BLOCK = 2;

/** The tutor accepts 1..1000 characters (api.md → POST /api/tutor/sessions/:id/messages). */
export const MAX_MESSAGE_LENGTH = 1000;

export function initialMicState({ sttSupported, hasLanguage }: { sttSupported: boolean; hasLanguage: boolean }): MicState {
  if (!sttSupported) return { blocked: 'unsupported', networkFailures: 0 };
  if (!hasLanguage) return { blocked: 'no-language', networkFailures: 0 };
  return { blocked: null, networkFailures: 0 };
}

/** The mic state and the message to show after a listening error. */
export function micStateAfterError(state: MicState, code: VoiceErrorCode): { state: MicState; message: VoiceMessageKey } {
  switch (code) {
    case 'unsupported':
    case 'permission-denied':
    case 'audio-capture':
      return { state: { ...state, blocked: code }, message: code };
    case 'network': {
      const networkFailures = state.networkFailures + 1;
      if (networkFailures >= NETWORK_FAILURES_TO_BLOCK) return { state: { blocked: 'network', networkFailures }, message: 'network' };
      return { state: { ...state, networkFailures }, message: 'networkRetry' };
    }
    case 'no-speech':
      return { state, message: 'didntCatch' };
    case 'aborted':
    default:
      return { state, message: 'micError' };
  }
}

/** A transcript came back: recognition works, so earlier `network` errors no longer count. */
export function micStateAfterSuccess(state: MicState): MicState {
  return state.networkFailures === 0 ? state : { ...state, networkFailures: 0 };
}

/**
 * What to send for a transcript: trimmed and cut to the server's limit, or null when nothing was
 * heard (an empty transcript sends nothing).
 */
export function voiceMessageContent(transcript: string): string | null {
  const text = transcript.trim();
  if (!text) return null;
  const chars = Array.from(text);
  return chars.length > MAX_MESSAGE_LENGTH ? chars.slice(0, MAX_MESSAGE_LENGTH).join('').trim() : text;
}

/**
 * Plan D5: spoken replies switch on at the learner's first mic use in a session, once. After that
 * the speaker toggle decides, so a learner who muted isn't unmuted by the next mic tap.
 */
export function shouldAutoEnableVoice({ voiceEnabled, alreadyDone }: { voiceEnabled: boolean; alreadyDone: boolean }): boolean {
  return !voiceEnabled && !alreadyDone;
}

/**
 * Dev-only latency estimate (plan D11, AC6 ≈ 5 s): when the learner stopped speaking. A
 * silence-ended turn stopped `silenceMs` after the last words; a tapped one at the tap.
 */
export function estimatedSpeechEnd({ stoppedAt, endedBy, silenceMs }: { stoppedAt: number; endedBy: 'silence' | 'tap'; silenceMs: number }): number {
  return endedBy === 'silence' ? stoppedAt - silenceMs : stoppedAt;
}
