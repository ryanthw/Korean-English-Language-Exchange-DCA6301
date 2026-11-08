// Speech-to-text with the browser's SpeechRecognition (task 033, D6KELE-20; voice.md).
// One listening session at a time. Recognition runs continuously and the module decides when the
// learner has stopped (RECOGNITION_SETTINGS.silenceMs after the last words, plan D3), then fires
// onSilence; the caller collects the result with stopListening(). Never throws (plan D8).
// No audio is recorded or sent anywhere by this module.
import { cancelSpeech } from './synthesis';
import {
  RECOGNITION_SETTINGS,
  VoiceError,
  joinTranscript,
  mapRecognitionError,
  speechDuration,
  type SpeechLang,
} from './voiceUtils';

export interface ListeningResult {
  transcript: string;
  durationMs: number;
}

interface Session {
  recognition: SpeechRecognition;
  finalText: string;
  interimText: string;
  startedAt: number;
  speechStartAt?: number;
  speechEndAt?: number;
  firstResultAt?: number;
  lastResultAt?: number;
  stoppedAt?: number;
  /** stopListening() was called (so the end isn't "on its own"). */
  stopRequested: boolean;
  /** The module aborted it (replaced, or nothing was said): ignore the browser's 'aborted' error. */
  abortedByModule: boolean;
  ended: boolean;
  error?: VoiceError;
  silenceTimer?: ReturnType<typeof setTimeout>;
  noSpeechTimer?: ReturnType<typeof setTimeout>;
  endWaiters: (() => void)[];
}

let session: Session | null = null;
const silenceListeners = new Set<() => void>();
const errorListeners = new Set<(error: VoiceError) => void>();

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

function recognitionConstructor(): SpeechRecognitionConstructor | undefined {
  if (typeof window === 'undefined') return undefined;
  return window.SpeechRecognition ?? window.webkitSpeechRecognition;
}

/** Whether this browser can turn speech into text (false in Firefox). */
export function isSttSupported(): boolean {
  return recognitionConstructor() !== undefined;
}

/** Called when listening ends on its own (the learner stopped speaking). Returns an unsubscribe function. */
export function onSilence(callback: () => void): () => void {
  silenceListeners.add(callback);
  return () => silenceListeners.delete(callback);
}

/** Called when listening fails (permission denied, no microphone, network…). Returns an unsubscribe function. */
export function onError(callback: (error: VoiceError) => void): () => void {
  errorListeners.add(callback);
  return () => errorListeners.delete(callback);
}

function emitError(error: VoiceError) {
  for (const listener of errorListeners) listener(error);
}

function clearTimers(s: Session) {
  clearTimeout(s.silenceTimer);
  clearTimeout(s.noSpeechTimer);
}

/**
 * Starts listening in `lang`; `onInterim` gets everything heard so far as it comes in.
 * Stops any reply being spoken. Starting again while listening replaces the old session.
 */
export function startListening(lang: SpeechLang, onInterim: (text: string) => void): void {
  const Recognition = recognitionConstructor();
  if (!Recognition) {
    emitError(new VoiceError('unsupported', 'Speech recognition is not available in this browser.'));
    return;
  }
  cancelSpeech();
  if (session && !session.ended) {
    session.abortedByModule = true;
    clearTimers(session);
    session.recognition.abort();
  }

  const recognition = new Recognition();
  recognition.lang = lang;
  recognition.continuous = RECOGNITION_SETTINGS.continuous;
  recognition.interimResults = RECOGNITION_SETTINGS.interimResults;
  recognition.maxAlternatives = RECOGNITION_SETTINGS.maxAlternatives;

  const s: Session = {
    recognition,
    finalText: '',
    interimText: '',
    startedAt: now(),
    stopRequested: false,
    abortedByModule: false,
    ended: false,
    endWaiters: [],
  };
  session = s;

  const stopForSilence = () => {
    if (s.ended || s.stopRequested) return;
    s.stoppedAt = now();
    recognition.stop(); // the browser sends its final result, then 'end' → onSilence
  };

  recognition.onspeechstart = () => {
    s.speechStartAt ??= now();
  };
  recognition.onspeechend = () => {
    s.speechEndAt = now();
  };
  recognition.onresult = (event) => {
    let finalText = '';
    let interimText = '';
    for (let i = 0; i < event.results.length; i++) {
      const result = event.results[i];
      if (result.isFinal) finalText += result[0].transcript;
      else interimText += result[0].transcript;
    }
    const at = now();
    s.finalText = finalText;
    s.interimText = interimText;
    s.firstResultAt ??= at;
    s.lastResultAt = at;
    clearTimeout(s.noSpeechTimer);
    clearTimeout(s.silenceTimer);
    s.silenceTimer = setTimeout(stopForSilence, RECOGNITION_SETTINGS.silenceMs);
    onInterim(joinTranscript(finalText, interimText));
  };
  recognition.onerror = (event) => {
    const code = mapRecognitionError(event.error);
    if (code === 'aborted' && (s.abortedByModule || s.stopRequested)) return;
    s.error ??= new VoiceError(code, event.message || event.error);
    if (session === s) emitError(s.error);
  };
  recognition.onend = () => {
    s.ended = true;
    clearTimers(s);
    s.stoppedAt ??= now();
    const waiters = s.endWaiters.splice(0);
    for (const resolve of waiters) resolve();
    if (session === s && !s.stopRequested && !s.abortedByModule && !s.error) {
      for (const listener of silenceListeners) listener();
    }
  };

  // Nothing heard at all: some browsers never end a continuous session by themselves.
  s.noSpeechTimer = setTimeout(() => {
    if (s.ended || s.firstResultAt !== undefined) return;
    s.error = new VoiceError('no-speech', 'No speech was detected.');
    s.abortedByModule = true;
    emitError(s.error);
    recognition.abort();
  }, RECOGNITION_SETTINGS.noSpeechMs);

  try {
    recognition.start();
  } catch (err) {
    s.ended = true;
    clearTimers(s);
    s.error = new VoiceError('aborted', err instanceof Error ? err.message : 'Could not start listening.');
    emitError(s.error);
  }
}

function waitForEnd(s: Session): Promise<void> {
  if (s.ended) return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      // The browser didn't end in time: drop the session and use what we have.
      s.abortedByModule = true;
      s.recognition.abort();
      s.ended = true;
      resolve();
    }, RECOGNITION_SETTINGS.stopTimeoutMs);
    s.endWaiters.push(() => {
      clearTimeout(timer);
      resolve();
    });
  });
}

/**
 * Stops listening (if it hasn't ended already) and resolves with the trimmed transcript and how
 * long the learner spoke. Resolves `{ transcript: '', durationMs: 0 }` when nothing was listening.
 * Rejects with a VoiceError when listening failed and nothing was recognized.
 */
export async function stopListening(): Promise<ListeningResult> {
  const s = session;
  if (!s) return { transcript: '', durationMs: 0 };
  if (!s.ended) {
    s.stopRequested = true;
    s.stoppedAt = now();
    clearTimers(s);
    s.recognition.stop();
  }
  await waitForEnd(s);
  if (session === s) session = null;

  // Some browsers don't turn the last interim text into a final result when stopped: keep it.
  const transcript = (s.finalText.trim() ? s.finalText : joinTranscript(s.finalText, s.interimText)).trim();
  if (!transcript && s.error) throw s.error;
  return {
    transcript,
    durationMs: transcript
      ? speechDuration({
          speechStartAt: s.speechStartAt,
          firstResultAt: s.firstResultAt,
          lastResultAt: s.lastResultAt,
          speechEndAt: s.speechEndAt,
          stoppedAt: s.stoppedAt,
        })
      : 0,
  };
}
