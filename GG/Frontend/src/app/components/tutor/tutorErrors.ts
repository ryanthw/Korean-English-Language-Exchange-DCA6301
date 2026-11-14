import { readTutorError } from '../../../api/tutor';

// Maps a rejected tutor call to what the UI shows (api.md → "AI rate limiting", task 041 plan D6).
// Pure functions, no React, so they can be checked without a browser.

export type TutorErrorKind =
  | 'rate-user'      // 429 scope "user": the learner's own daily limit
  | 'rate-service'   // 429 scope "service": the shared Gemini quota
  | 'unavailable'    // 503 AI_UNAVAILABLE
  | 'not-active'     // 409 SESSION_NOT_ACTIVE
  | 'profile'        // 400 VALIDATION_ERROR on start: profile has no target language / level
  | 'not-found'      // 403 / 404
  | 'other';

export interface TutorErrorInfo {
  kind: TutorErrorKind;
  retryAfterSeconds?: number;
}

export function classifyTutorError(error: unknown): TutorErrorInfo {
  const { status, body } = readTutorError(error);
  const retry = typeof body.retryAfterSeconds === 'number' && body.retryAfterSeconds >= 0
    ? Math.ceil(body.retryAfterSeconds)
    : undefined;
  if (status === 429 || body.code === 'RATE_LIMITED') {
    // Only an explicit scope "user" disables typing; anything else is shown as the shared service being busy.
    return { kind: body.scope === 'user' ? 'rate-user' : 'rate-service', retryAfterSeconds: retry };
  }
  if (status === 503 || body.code === 'AI_UNAVAILABLE') return { kind: 'unavailable' };
  if (status === 409 && body.code === 'SESSION_NOT_ACTIVE') return { kind: 'not-active' };
  if (status === 400 && body.code === 'VALIDATION_ERROR') return { kind: 'profile' };
  if (status === 403 || status === 404) return { kind: 'not-found' };
  return { kind: 'other' };
}

/** "2 h 10 min" / "45 min" / "30 s" (Korean: "2시간 10분" / "45분" / "30초"). Rounds up; never "0". */
export function formatRetryTime(seconds: number | undefined, lang: 'en' | 'ko'): string {
  if (seconds === undefined || !Number.isFinite(seconds)) {
    return lang === 'ko' ? '잠시 후' : 'a little while';
  }
  const total = Math.max(1, Math.ceil(seconds));
  if (total < 60) return lang === 'ko' ? `${total}초` : `${total} s`;
  const minutes = Math.ceil(total / 60);
  if (minutes < 60) return lang === 'ko' ? `${minutes}분` : `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (lang === 'ko') return m ? `${h}시간 ${m}분` : `${h}시간`;
  return m ? `${h} h ${m} min` : `${h} h`;
}
