// Pure helpers for the Voice I/O module (task 033, D6KELE-20). No browser APIs here, so they can
// be tested once the frontend has a test runner (plan D2). Settings and the voice-name list come
// from D6KELE-9's findings (docs/research/voice-browser-support.md) and may change with them.

/** The recognition and synthesis languages the tutor uses (voice.md). */
export type SpeechLang = 'ko-KR' | 'en-US';

/** Errors the module reports (voice.md → Voice I/O Module). */
export type VoiceErrorCode = 'unsupported' | 'permission-denied' | 'no-speech' | 'audio-capture' | 'network' | 'aborted';

export class VoiceError extends Error {
  readonly code: VoiceErrorCode;

  constructor(code: VoiceErrorCode, message?: string) {
    super(message || code);
    this.name = 'VoiceError';
    this.code = code;
  }
}

/**
 * Recognition settings (plan D3). `continuous` stays on because Chrome ends a `continuous = false`
 * session at the first pause (it cut "안녕하세요, 만나서 반가워요." after the comma), so the module
 * decides when the learner stopped: `silenceMs` after the last result. `noSpeechMs`: give up if
 * nothing was heard at all (Safari may never end a continuous session by itself).
 */
export const RECOGNITION_SETTINGS = Object.freeze({
  continuous: true,
  interimResults: true,
  maxAlternatives: 1,
  silenceMs: 1500,
  noSpeechMs: 8000,
  /** How long stopListening waits for the browser's final result before giving up. */
  stopTimeoutMs: 3000,
});

/** The tutor session's `targetLanguage` (`'Korean'` / `'English'`) → the speech language, or null if unknown. */
export function speechLangFor(targetLanguage: string | null | undefined): SpeechLang | null {
  const value = (targetLanguage ?? '').trim().toLowerCase();
  if (value === 'korean' || value === 'ko' || value === 'ko-kr' || value === '한국어') return 'ko-KR';
  if (value === 'english' || value === 'en' || value === 'en-us' || value === '영어') return 'en-US';
  return null;
}

/** A SpeechRecognitionErrorEvent's `error` → the module's error code. */
export function mapRecognitionError(error: string): VoiceErrorCode {
  switch (error) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'permission-denied';
    case 'no-speech':
      return 'no-speech';
    case 'audio-capture':
      return 'audio-capture';
    case 'aborted':
      return 'aborted';
    case 'language-not-supported':
      return 'unsupported';
    case 'network':
    default:
      // Unknown codes are failures of the recognition service.
      return 'network';
  }
}

/** Joins final and interim text into what the learner said so far. */
export function joinTranscript(finalText: string, interimText: string): string {
  return `${finalText} ${interimText}`.replace(/\s+/g, ' ').trim();
}

const TERMINATORS = '.!?…。！？';
const CLOSERS = '"\'”’)]）」』';

/**
 * Splits a tutor reply into pieces that are spoken one at a time (plan D5), so long replies are
 * spoken in full (Chrome stops a single utterance after about 15 s). Breaks after sentence
 * punctuation that is followed by whitespace or the end (so "3.5" stays whole) and at line breaks.
 * Pieces shorter than `minLength` join the next one; pieces longer than `maxLength` are split at
 * the last comma, or else the last space, before the limit.
 */
export function splitSentences(text: string, { minLength = 20, maxLength = 200 }: { minLength?: number; maxLength?: number } = {}): string[] {
  const raw: string[] = [];
  let current = '';
  const chars = Array.from(text ?? '');
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (ch === '\n' || ch === '\r') {
      if (current.trim()) raw.push(current.trim());
      current = '';
      continue;
    }
    current += ch;
    if (TERMINATORS.includes(ch)) {
      // Keep repeated terminators and closing quotes/brackets with the sentence.
      while (i + 1 < chars.length && (TERMINATORS.includes(chars[i + 1]) || CLOSERS.includes(chars[i + 1]))) current += chars[++i];
      const next = chars[i + 1];
      if (next === undefined || /\s/.test(next)) {
        raw.push(current.trim());
        current = '';
      }
    }
  }
  if (current.trim()) raw.push(current.trim());

  const merged: string[] = [];
  for (const piece of raw.map((p) => p.replace(/\s+/g, ' '))) {
    const last = merged[merged.length - 1];
    if (last !== undefined && Array.from(last).length < minLength) merged[merged.length - 1] = `${last} ${piece}`;
    else merged.push(piece);
  }
  // A short last piece joins the one before it.
  if (merged.length > 1 && Array.from(merged[merged.length - 1]).length < minLength) {
    const tail = merged.pop() as string;
    merged[merged.length - 1] = `${merged[merged.length - 1]} ${tail}`;
  }

  return merged.flatMap((piece) => splitLong(piece, maxLength));
}

function splitLong(piece: string, maxLength: number): string[] {
  const out: string[] = [];
  let rest = piece;
  while (Array.from(rest).length > maxLength) {
    const head = Array.from(rest).slice(0, maxLength).join('');
    let cut = Math.max(head.lastIndexOf(','), head.lastIndexOf('，'), head.lastIndexOf('、'));
    if (cut < maxLength / 3) cut = head.lastIndexOf(' ');
    if (cut < maxLength / 3) cut = head.length - 1; // no good break: hard cut
    out.push(rest.slice(0, cut + 1).trim());
    rest = rest.slice(cut + 1).trim();
  }
  if (rest) out.push(rest);
  return out;
}

/** The fields of SpeechSynthesisVoice the selection rule uses. */
export interface VoiceLike {
  name: string;
  lang: string;
  localService: boolean;
  default: boolean;
}

const normalizeLang = (lang: string) => lang.replace('_', '-').toLowerCase();

/** Voice names that are usually the more natural ones (Chrome's Google voices, Edge's Online (Natural), Apple's Premium/Enhanced). */
export const NATURAL_VOICE_PATTERN = /natural|online|neural|google|premium|enhanced/i;

/**
 * The voice to speak `lang` with (plan D6): voices with exactly that language, else the same
 * language prefix (`ko`, `en`); among them natural-sounding names first, then local voices, then
 * the browser default. Null when no voice speaks the language (→ isTtsSupported is false).
 */
export function pickVoice<V extends VoiceLike>(voices: readonly V[], lang: SpeechLang): V | null {
  const wanted = normalizeLang(lang);
  const prefix = wanted.slice(0, 2);
  const exact = voices.filter((v) => normalizeLang(v.lang) === wanted);
  const pool = exact.length > 0 ? exact : voices.filter((v) => normalizeLang(v.lang).slice(0, 2) === prefix);
  if (pool.length === 0) return null;
  const score = (v: V) => (NATURAL_VOICE_PATTERN.test(v.name) ? 4 : 0) + (v.localService ? 2 : 0) + (v.default ? 1 : 0);
  return pool.reduce((best, v) => (score(v) > score(best) ? v : best), pool[0]);
}

/** speechDurationMs for a message: from the start of speech to the last recognized words (plan D4). */
export function speechDuration({ speechStartAt, firstResultAt, lastResultAt, speechEndAt, stoppedAt }: {
  speechStartAt?: number;
  firstResultAt?: number;
  lastResultAt?: number;
  speechEndAt?: number;
  stoppedAt?: number;
}): number {
  const start = speechStartAt ?? firstResultAt;
  const end = lastResultAt ?? speechEndAt ?? stoppedAt;
  if (start === undefined || end === undefined) return 0;
  return Math.max(0, Math.round(end - start));
}
