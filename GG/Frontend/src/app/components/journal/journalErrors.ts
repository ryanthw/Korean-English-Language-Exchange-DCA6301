import { readTutorError } from '../../../api/tutor';
import { formatRetryTime } from '../tutor/tutorErrors';

// Maps a rejected journal call to what the UI shows (task 059 contract, task 064).
// Pure functions, no React, so they can be checked without a browser. Copy follows the tutor's
// (TutorErrorBanner, task 041 D6) with "the checker" in place of "the tutor".

export type JournalErrorKind =
  | 'profile'        // 409 PROFILE_INCOMPLETE: no target language
  | 'rate-user'      // 429 scope "user": the learner's 3 checks for today are used
  | 'rate-service'   // 429 scope "service": the shared Gemini quota
  | 'unavailable'    // 503 AI_UNAVAILABLE
  | 'validation'     // 400 VALIDATION_ERROR: empty or too long
  | 'not-found'      // 404: no entry today (or it was deleted)
  | 'other';

export interface JournalErrorInfo {
  kind: JournalErrorKind;
  retryAfterSeconds?: number;
}

export function classifyJournalError(error: unknown): JournalErrorInfo {
  const { status, body } = readTutorError(error);
  const retry =
    typeof body.retryAfterSeconds === 'number' && body.retryAfterSeconds >= 0
      ? Math.ceil(body.retryAfterSeconds)
      : undefined;
  if (status === 409 || body.code === 'PROFILE_INCOMPLETE') return { kind: 'profile' };
  if (status === 429 || body.code === 'RATE_LIMITED') {
    // Only an explicit scope "user" means the learner's own limit; anything else is the shared service.
    return { kind: body.scope === 'user' ? 'rate-user' : 'rate-service', retryAfterSeconds: retry };
  }
  if (status === 503 || body.code === 'AI_UNAVAILABLE') return { kind: 'unavailable' };
  if (status === 400 || body.code === 'VALIDATION_ERROR') return { kind: 'validation' };
  if (status === 404 || body.code === 'NOT_FOUND') return { kind: 'not-found' };
  return { kind: 'other' };
}

type T = (en: string, ko: string) => string;

/**
 * The banner text for a failed check, and whether Retry can help. The learner's own limit can't
 * be retried until local midnight, so it has no Retry. Every message says the text is kept.
 */
export function journalErrorCopy(
  error: JournalErrorInfo,
  t: T,
  lang: 'en' | 'ko',
): { message: string; canRetry: boolean } {
  const time = formatRetryTime(error.retryAfterSeconds, lang);
  switch (error.kind) {
    case 'rate-user':
      return {
        message: t(
          `You've used all your checks for today. Your writing is saved, so you can check it again in ${time}.`,
          `오늘 검사 횟수를 모두 사용했어요. 작성한 글은 저장되어 있으니 ${time} 후에 다시 검사해 주세요.`,
        ),
        canRetry: false,
      };
    case 'rate-service':
      return {
        message: t(
          `The checker is busy right now, try again in ${time}. Your writing is kept here.`,
          `검사 기능이 지금 많이 바빠요. ${time} 후에 다시 시도해 주세요. 작성한 글은 그대로 있어요.`,
        ),
        canRetry: true,
      };
    case 'unavailable':
      return {
        message: t(
          "The checker isn't available right now. Your writing is kept here, so you can try again.",
          '검사 기능을 지금은 사용할 수 없어요. 작성한 글은 그대로 있으니 다시 시도해 주세요.',
        ),
        canRetry: true,
      };
    case 'validation':
      return {
        message: t(
          'Write between 1 and 1000 characters, then check again.',
          '1자에서 1000자 사이로 작성한 뒤 다시 검사해 주세요.',
        ),
        canRetry: false,
      };
    default:
      return {
        message: t(
          'Something went wrong. Your writing is kept here, so you can try again.',
          '문제가 생겼어요. 작성한 글은 그대로 있으니 다시 시도해 주세요.',
        ),
        canRetry: true,
      };
  }
}
