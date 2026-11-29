// Text-to-speech with the browser's speechSynthesis (task 033, D6KELE-20; voice.md).
// Speaks one reply at a time, sentence by sentence, with the voice from pickVoice. Never throws:
// without speechSynthesis or a voice for the language, speak() resolves without speaking.
import { pickVoice, splitSentences, type SpeechLang } from './voiceUtils';

const VOICES_TIMEOUT_MS = 2000;

const hasSynthesis = () => typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';

let voicesPromise: Promise<SpeechSynthesisVoice[]> | null = null;

/** The browser's voices. Some browsers fill the list only after `voiceschanged`; waits up to 2 s for it. */
function loadVoices(): Promise<SpeechSynthesisVoice[]> {
  if (!hasSynthesis()) return Promise.resolve([]);
  const now = window.speechSynthesis.getVoices();
  if (now.length > 0) return Promise.resolve(now);
  if (!voicesPromise) {
    voicesPromise = new Promise((resolve) => {
      const done = () => {
        window.speechSynthesis.removeEventListener('voiceschanged', done);
        clearTimeout(timer);
        const list = window.speechSynthesis.getVoices();
        voicesPromise = list.length > 0 ? Promise.resolve(list) : null; // try again next time if still empty
        resolve(list);
      };
      const timer = setTimeout(done, VOICES_TIMEOUT_MS);
      window.speechSynthesis.addEventListener('voiceschanged', done);
    });
  }
  return voicesPromise;
}

/** Whether replies can be spoken in `lang` here: speechSynthesis exists and has a voice for the language. */
export async function isTtsSupported(lang: SpeechLang): Promise<boolean> {
  if (!hasSynthesis()) return false;
  return pickVoice(await loadVoices(), lang) !== null;
}

// Each speak() gets a number; cancelSpeech() and a newer speak() move it on, which stops the old one.
let generation = 0;
let finishCurrent: (() => void) | null = null;

/**
 * Speaks `text` in `lang` and resolves when it has been spoken in full or was cancelled.
 * Cancels anything already being spoken (one utterance at a time).
 */
export async function speak(text: string, lang: SpeechLang): Promise<void> {
  if (!hasSynthesis()) return;
  cancelSpeech();
  const mine = ++generation;
  const pieces = splitSentences(text);
  if (pieces.length === 0) return;
  const voice = pickVoice(await loadVoices(), lang);
  if (!voice || mine !== generation) return;

  for (const piece of pieces) {
    if (mine !== generation) return;
    await speakPiece(piece, lang, voice);
  }
}

function speakPiece(piece: string, lang: SpeechLang, voice: SpeechSynthesisVoice): Promise<void> {
  return new Promise((resolve) => {
    const utterance = new SpeechSynthesisUtterance(piece);
    utterance.lang = lang;
    utterance.voice = voice;
    let settled = false;
    // If the browser never reports the end (it happens with network voices), move on anyway.
    const safety = setTimeout(() => finish(), 5000 + Array.from(piece).length * 200);
    function finish() {
      if (settled) return;
      settled = true;
      clearTimeout(safety);
      if (finishCurrent === finish) finishCurrent = null;
      resolve();
    }
    finishCurrent = finish;
    utterance.onend = finish;
    utterance.onerror = finish; // 'interrupted' / 'canceled' after cancel(), or a synthesis failure
    window.speechSynthesis.speak(utterance);
  });
}

/** Stops speaking at once; the pending speak() resolves. */
export function cancelSpeech(): void {
  generation++;
  if (!hasSynthesis()) return;
  window.speechSynthesis.cancel();
  finishCurrent?.();
}

let primed = false;

/**
 * Call inside a user gesture (the mic tap) so later replies can be spoken (plan D7). iOS Safari
 * speaks only from a user gesture until speech has been started once on the page. Elsewhere it's
 * harmless; it runs once per page.
 */
export function primeSpeech(): void {
  if (primed || !hasSynthesis()) return;
  primed = true;
  const utterance = new SpeechSynthesisUtterance(' ');
  utterance.volume = 0;
  window.speechSynthesis.speak(utterance);
}
