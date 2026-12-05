// What the AI Assistant and the Translator show when a request fails (D6KELE-126, task 089).
// The text is chosen from the status and code only. The server's own error text is never shown:
// it used to contain operator instructions (API keys, URLs) and raw server errors.
import { dailyLimitMessage, dailyLimitRetrySeconds } from './aiLimit';

type Translate = (en: string, ko: string) => string;

function statusAndCode(err: unknown): { status?: number; code?: string } {
  const res = (err as { response?: { status?: number; data?: unknown } } | null)?.response;
  const data = res?.data;
  const code = data && typeof data === 'object' ? (data as { code?: unknown }).code : undefined;
  return { status: res?.status, code: typeof code === 'string' ? code : undefined };
}

/** The assistant's reply bubble for a failed message. */
export function assistantErrorText(err: unknown, t: Translate): string {
  const limitSeconds = dailyLimitRetrySeconds(err);
  if (limitSeconds !== null) return dailyLimitMessage(limitSeconds, t);
  const { status, code } = statusAndCode(err);
  if (status === 429 || code === 'GEMINI_QUOTA') {
    return t(
      'Sorry! The AI assistant is busy right now. Please try again in a little while.',
      '죄송해요! 지금은 AI 도우미가 바빠요. 잠시 후 다시 시도해 주세요.',
    );
  }
  // Voice clips over the server's limit (10 MB; task 090) or not audio.
  if (status === 413 || code === 'FILE_TOO_LARGE') {
    return t(
      'Sorry! That voice message is too long. Please send a shorter one.',
      '죄송해요! 음성 메시지가 너무 길어요. 더 짧게 보내 주세요.',
    );
  }
  if (code === 'INVALID_FILE_TYPE' || code === 'INVALID_UPLOAD') {
    return t(
      "Sorry! That recording couldn't be sent. Please try recording again.",
      '죄송해요! 녹음을 보낼 수 없었어요. 다시 녹음해 주세요.',
    );
  }
  if (status === 503) {
    return t(
      "Sorry! The AI assistant isn't available right now. Please try again later.",
      '죄송해요! 지금은 AI 도우미를 사용할 수 없어요. 나중에 다시 시도해 주세요.',
    );
  }
  return t('Sorry! Something went wrong. Please try again.', '죄송해요! 문제가 발생했어요. 다시 시도해 주세요.');
}

/** The Translator's error line for a failed translation. */
export function translateErrorText(err: unknown, t: Translate): string {
  const limitSeconds = dailyLimitRetrySeconds(err);
  if (limitSeconds !== null) return dailyLimitMessage(limitSeconds, t);
  const { status } = statusAndCode(err);
  if (status === 429) {
    return t('Translation is busy right now. Please try again in a little while.', '지금은 번역이 바빠요. 잠시 후 다시 시도해 주세요.');
  }
  if (status === 503) {
    return t("Translation isn't available right now. Please try again later.", '지금은 번역을 사용할 수 없어요. 나중에 다시 시도해 주세요.');
  }
  return t('Translation failed', '번역에 실패했습니다');
}
