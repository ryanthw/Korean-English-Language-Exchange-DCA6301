// AI Assistant and Translator error text (D6KELE-126, task 089): friendly, bilingual, and never the
// server's own error text.
import { describe, expect, it } from 'vitest';
import { assistantErrorText, translateErrorText } from './aiErrors';

const en = (e: string) => e;
const ko = (_e: string, k: string) => k;
const axiosError = (status: number, data: unknown) => ({ message: 'Request failed with status code ' + status, response: { status, data } });
const OPERATOR_TEXT = 'Add GEMINI_API_KEY to GG/Backend/.env. Get a key at https://aistudio.google.com/apikey';

describe('assistantErrorText', () => {
  it('never shows the server error text, in either language', () => {
    for (const err of [
      axiosError(503, { code: 'GEMINI_KEY_REVOKED', error: OPERATOR_TEXT }),
      axiosError(503, { error: OPERATOR_TEXT }),
      axiosError(500, { error: 'ER_NO_SUCH_TABLE: secret' }),
      axiosError(400, { error: 'Missing message/audio or userId' }),
      axiosError(500, 'plain text body'),
      new Error('Network Error'),
      null,
    ]) {
      for (const t of [en, ko]) {
        const text = assistantErrorText(err, t);
        expect(text).not.toMatch(/GEMINI|https?:|\.env|ER_NO_SUCH|Missing message|Network Error|plain text/);
      }
    }
  });

  it('quota → "busy"; outage → "not available"; anything else → generic', () => {
    expect(assistantErrorText(axiosError(503, { code: 'GEMINI_QUOTA', error: OPERATOR_TEXT }), en)).toMatch(/busy/);
    expect(assistantErrorText(axiosError(503, { code: 'GEMINI_QUOTA' }), ko)).toMatch(/바빠요/);
    expect(assistantErrorText(axiosError(503, { code: 'AI_UNAVAILABLE' }), en)).toMatch(/isn't available/);
    expect(assistantErrorText(axiosError(503, {}), ko)).toMatch(/사용할 수 없어요/);
    expect(assistantErrorText(axiosError(500, {}), en)).toBe('Sorry! Something went wrong. Please try again.');
    expect(assistantErrorText(axiosError(500, {}), ko)).toBe('죄송해요! 문제가 발생했어요. 다시 시도해 주세요.');
  });

  it('a voice clip over the limit or of the wrong type gets its own message (task 090)', () => {
    expect(assistantErrorText(axiosError(413, { code: 'FILE_TOO_LARGE', error: 'server text' }), en)).toBe('Sorry! That voice message is too long. Please send a shorter one.');
    expect(assistantErrorText(axiosError(413, 'Payload Too Large'), ko)).toBe('죄송해요! 음성 메시지가 너무 길어요. 더 짧게 보내 주세요.');
    for (const code of ['INVALID_FILE_TYPE', 'INVALID_UPLOAD']) {
      expect(assistantErrorText(axiosError(400, { code, error: 'server text' }), en)).toMatch(/couldn't be sent/);
      expect(assistantErrorText(axiosError(400, { code }), ko)).toMatch(/다시 녹음해/);
    }
  });

  it('keeps the daily-limit message for the user 429', () => {
    const err = axiosError(429, { code: 'RATE_LIMITED', scope: 'user', retryAfterSeconds: 3600 });
    expect(assistantErrorText(err, en)).toMatch(/today's AI limit/);
  });
});

describe('translateErrorText', () => {
  it('maps by status and never shows the server text', () => {
    expect(translateErrorText(axiosError(503, { error: OPERATOR_TEXT }), en)).toBe("Translation isn't available right now. Please try again later.");
    expect(translateErrorText(axiosError(429, { error: 'quota exceeded, see https://ai.dev' }), ko)).toBe('지금은 번역이 바빠요. 잠시 후 다시 시도해 주세요.');
    expect(translateErrorText(axiosError(500, { error: 'Translation failed.' }), ko)).toBe('번역에 실패했습니다');
    expect(translateErrorText(new Error('Network Error'), en)).toBe('Translation failed');
  });

  it('keeps the daily-limit message for the user 429', () => {
    const err = axiosError(429, { code: 'RATE_LIMITED', scope: 'user', retryAfterSeconds: 60 });
    expect(translateErrorText(err, ko)).toMatch(/오늘의 AI 사용 한도/);
  });
});
