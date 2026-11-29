// State and wiring for the tutor's voice controls (task 037, D6KELE-31; features/voice.md → Behavior).
// useTutorVoiceSlots (voiceSlots.tsx) passes the chat page's TutorVoiceContext; the components in
// this folder render what this hook returns. Only text leaves the browser: the transcript goes
// through context.send, and the speaker setting through updateSession.
import { useCallback, useEffect, useRef, useState } from 'react';
import { updateSession } from '../../../../api/tutor';
import type { TutorVoiceContext } from '../voiceSlots';
import {
  cancelSpeech,
  isSttSupported,
  isTtsSupported,
  onError,
  onSilence,
  primeSpeech,
  speak,
  speechLangFor,
  startListening,
  stopListening,
} from '@/lib/voice';
import { RECOGNITION_SETTINGS } from '@/lib/voice/voiceUtils';
import {
  estimatedSpeechEnd,
  initialMicState,
  micStateAfterError,
  micStateAfterSuccess,
  shouldAutoEnableVoice,
  voiceMessageContent,
  type MicState,
  type VoiceMessageKey,
} from './voiceState';

/** A tutor message as far as speaking it goes. Never pass a learner message (corrections live there). */
export interface SpokenMessage {
  id: number | string;
  content: string;
}

const NOTICE_KEY = 'langmatch.tutor.micNoticeAck';
const autoOnKey = (sessionId: number | string) => `langmatch.tutor.voiceAutoOn.${sessionId}`;

function readFlag(key: string): boolean {
  try {
    return localStorage.getItem(key) === '1';
  } catch {
    return false; // storage blocked: behave as if not set
  }
}

function writeFlag(key: string): void {
  try {
    localStorage.setItem(key, '1');
  } catch {
    // storage blocked: the notice shows again next time, which is safe
  }
}

const now = () => performance.now();

/** How long a message next to the mic stays up. */
const MESSAGE_MS = 6000;

export function useTutorVoice({ sessionId, targetLanguage, voiceEnabled, replyPending, send, setVoiceEnabled }: TutorVoiceContext) {
  const lang = speechLangFor(targetLanguage);
  const sttSupported = isSttSupported();

  const [mic, setMic] = useState<MicState>(() => initialMicState({ sttSupported, hasLanguage: lang !== null }));
  const [listening, setListening] = useState(false);
  const [sending, setSending] = useState(false);
  const [interim, setInterim] = useState('');
  const [message, setMessage] = useState<VoiceMessageKey | null>(null);
  const [noticeOpen, setNoticeOpen] = useState(false);
  const [voiceOn, setVoiceOnState] = useState(voiceEnabled);
  const [ttsAvailable, setTtsAvailable] = useState<boolean | null>(null);
  const [speakingId, setSpeakingId] = useState<SpokenMessage['id'] | null>(null);

  // Refs for values the module callbacks read after a render.
  const listeningRef = useRef(false);
  const mountedRef = useRef(true);
  const micRef = useRef(mic);
  micRef.current = mic;
  const voiceOnRef = useRef(voiceOn);
  voiceOnRef.current = voiceOn;
  const speakTokenRef = useRef(0);
  const latencyRef = useRef<{ speechEnd: number } | null>(null);
  const contextRef = useRef({ sessionId, send, setVoiceEnabled });
  contextRef.current = { sessionId, send, setVoiceEnabled };

  // Messages next to the mic go away by themselves; a blocked mic keeps its tooltip.
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(null), MESSAGE_MS);
    return () => clearTimeout(timer);
  }, [message]);

  // The saved value wins when it changes (another tab, a reload of the session).
  useEffect(() => setVoiceOnState(voiceEnabled), [voiceEnabled]);

  useEffect(() => {
    setMic(initialMicState({ sttSupported, hasLanguage: lang !== null }));
  }, [sttSupported, lang]);

  useEffect(() => {
    let cancelled = false;
    setTtsAvailable(null);
    if (!lang) {
      setTtsAvailable(false);
      return;
    }
    isTtsSupported(lang).then((ok) => {
      if (!cancelled) setTtsAvailable(ok);
    });
    return () => {
      cancelled = true;
    };
  }, [lang]);

  const stopSpeaking = useCallback(() => {
    speakTokenRef.current += 1;
    cancelSpeech();
    setSpeakingId(null);
  }, []);

  const speakMessage = useCallback(
    async (m: SpokenMessage) => {
      if (!lang || !m.content.trim()) return;
      const token = ++speakTokenRef.current;
      setSpeakingId(m.id);
      try {
        await speak(m.content, lang);
      } catch {
        // speak() isn't expected to fail; if a browser does, the reply is still shown as text
      } finally {
        if (mountedRef.current && speakTokenRef.current === token) setSpeakingId(null);
      }
    },
    [lang],
  );

  const setVoiceOn = useCallback(async (enabled: boolean) => {
    const previous = voiceOnRef.current;
    if (previous === enabled) return;
    setVoiceOnState(enabled);
    if (!enabled) stopSpeaking();
    try {
      const { sessionId: id, setVoiceEnabled: syncPage } = contextRef.current;
      const res = await updateSession(id, { voiceEnabled: enabled });
      // Keep the chat page's session in step; the server's value wins if it differs.
      syncPage(res?.session?.voiceEnabled ?? enabled);
    } catch {
      if (!mountedRef.current) return;
      setVoiceOnState(previous);
      setMessage('saveFailed');
    }
  }, [stopSpeaking]);

  /**
   * Ends the current listening turn and sends what was heard. `send: false` (after an error) only
   * resets: a turn cut by an error isn't sent half-heard.
   */
  const finish = useCallback(async (endedBy: 'silence' | 'tap', { send = true }: { send?: boolean } = {}) => {
    if (!listeningRef.current) return;
    listeningRef.current = false;
    setListening(false);
    // TutorChat stays mounted from /tutor/1 to /tutor/2: a turn heard in one session must never be
    // sent to the next one, even if the session changes while stopListening() is still settling.
    const heardIn = contextRef.current.sessionId;
    let result;
    try {
      result = await stopListening();
    } catch {
      return; // the error was already reported through onError
    }
    if (!mountedRef.current || contextRef.current.sessionId !== heardIn) return;
    const stoppedAt = now();
    setInterim('');
    if (!send) return;
    const content = voiceMessageContent(result.transcript);
    if (!content) {
      setMessage('didntCatch');
      return;
    }
    setMic((s) => micStateAfterSuccess(s));
    latencyRef.current = { speechEnd: estimatedSpeechEnd({ stoppedAt, endedBy, silenceMs: RECOGNITION_SETTINGS.silenceMs }) };
    setSending(true);
    try {
      // On failure the chat page shows its error banner (with Retry); no reply, so no latency to log.
      const ok = await contextRef.current.send({ content, inputMode: 'voice', speechDurationMs: result.durationMs });
      if (!ok) latencyRef.current = null;
    } catch {
      latencyRef.current = null;
    } finally {
      if (mountedRef.current) setSending(false);
    }
  }, []);

  // Module events: the learner stopped talking, or listening failed.
  useEffect(() => {
    const offSilence = onSilence(() => void finish('silence'));
    const offError = onError((error) => {
      if (!mountedRef.current) return;
      const next = micStateAfterError(micRef.current, error.code);
      setMic(next.state);
      setMessage(next.message);
      setInterim('');
      void finish('tap', { send: false }); // reset the listening state; nothing is sent
    });
    return () => {
      offSilence();
      offError();
    };
  }, [finish]);

  // Leaving the page (unmount, route change, another session): stop listening without sending, stop speech.
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (listeningRef.current) {
        listeningRef.current = false;
        stopListening().catch(() => undefined);
      }
      speakTokenRef.current += 1;
      cancelSpeech();
      // Another session in the same mounted page (/tutor/1 → /tutor/2) starts clean.
      setListening(false);
      setInterim('');
      setSpeakingId(null);
      latencyRef.current = null;
    };
  }, [sessionId]);

  /** Starts listening. Must run inside the click (iOS: primeSpeech and the permission prompt). */
  const begin = useCallback(() => {
    if (!lang || micRef.current.blocked) return;
    primeSpeech();
    speakTokenRef.current += 1; // startListening cancels speech; drop the speaking state too
    setSpeakingId(null);
    setMessage(null);
    setInterim('');
    listeningRef.current = true;
    setListening(true);

    const alreadyDone = readFlag(autoOnKey(sessionId));
    if (!alreadyDone) writeFlag(autoOnKey(sessionId));
    if (shouldAutoEnableVoice({ voiceEnabled: voiceOnRef.current, alreadyDone })) void setVoiceOn(true);

    startListening(lang, (text) => {
      if (listeningRef.current) setInterim(text);
    });
  }, [lang, sessionId, setVoiceOn]);

  const disabled = mic.blocked !== null || sending || (replyPending && !listening);

  /** The mic button: start (after the notice, the first time) or stop and send. */
  const toggleMic = useCallback(() => {
    if (listeningRef.current) {
      void finish('tap');
      return;
    }
    if (disabled) return;
    if (!readFlag(NOTICE_KEY)) {
      setNoticeOpen(true);
      return;
    }
    begin();
  }, [begin, disabled, finish]);

  const acceptNotice = useCallback(() => {
    writeFlag(NOTICE_KEY);
    setNoticeOpen(false);
    begin(); // same click as "Continue", so still a user gesture
  }, [begin]);

  const dismissNotice = useCallback(() => setNoticeOpen(false), []);

  const explainBlocked = useCallback(() => {
    if (micRef.current.blocked) setMessage(micRef.current.blocked);
  }, []);

  /** D6KELE-15's onReply: speak a new tutor reply when voice is on (plan D9). */
  const onReply = useCallback(
    (reply: SpokenMessage) => {
      const latency = latencyRef.current;
      latencyRef.current = null;
      if (!voiceOnRef.current || listeningRef.current) return;
      const replyAt = now();
      void speakMessage(reply);
      if (import.meta.env.DEV && latency) {
        // Plan D11 (AC6 ≈ 5 s). "speak" is when speak() was called; audio starts shortly after.
        console.info('[voice latency]', {
          speechEndToReplyMs: Math.round(replyAt - latency.speechEnd),
          speechEndToSpeakMs: Math.round(now() - latency.speechEnd),
        });
      }
    },
    [speakMessage],
  );

  const phase: 'idle' | 'listening' | 'sending' | 'speaking' = listening
    ? 'listening'
    : sending || replyPending
      ? 'sending'
      : speakingId !== null
        ? 'speaking'
        : 'idle';

  return {
    lang,
    phase,
    listening,
    interim,
    message,
    /** Shows why the mic is disabled (a tap on the disabled mic; phones have no tooltips). */
    explainBlocked,
    micBlocked: mic.blocked,
    micDisabled: disabled,
    toggleMic,
    noticeOpen,
    acceptNotice,
    dismissNotice,
    voiceOn,
    setVoiceOn,
    /** null while checking; false = no voice for the language in this browser. */
    ttsAvailable,
    speakingId,
    onReply,
    replay: speakMessage,
    stopSpeaking,
  };
}

export type TutorVoice = ReturnType<typeof useTutorVoice>;
