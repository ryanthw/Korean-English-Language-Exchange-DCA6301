import { http } from './http';

// Writing Journal client (task 059 contract → docs/api.md "New endpoints — Writing Journal", task 062).
// The shared http client resolves to the response body (its interceptor returns response.data),
// so each call casts to the body type, as tutor.ts does. Errors are axios errors; read them with
// readTutorError() from ./tutor (same { code, message, retryAfterSeconds, scope } body).
// Never add userId, tokenCount or model: the server never returns them.

export type JournalFeedbackType = 'grammar' | 'vocabulary' | 'spelling';

export type JournalFeedbackItem = {
  type: JournalFeedbackType;
  original: string;
  suggestion: string;
  note: string;
};

export type JournalEntry = {
  id: number;
  /** The user's local date, YYYY-MM-DD. */
  entryDate: string;
  targetLanguage: 'English' | 'Korean';
  content: string;
  /** null = no changes needed, or never checked. */
  correctedText: string | null;
  /** At most 5. */
  feedback: JournalFeedbackItem[];
  /** In the learner's native language. */
  overallComment: string | null;
  /** ISO-8601. */
  checkedAt: string | null;
  checkCount: number;
  /** The content was edited since the last check. */
  feedbackStale: boolean;
  /** entryDate is today. */
  editable: boolean;
};

export type JournalEntrySummary = {
  id: number;
  entryDate: string;
  /** At most 120 chars. */
  preview: string;
  checked: boolean;
  correctionCount: number;
};

/** Content limit (PUT /today accepts 1–1000 chars after trimming). */
export const MAX_JOURNAL_CHARS = 1000;

export const getJournalToday = () =>
  http.get('/api/journal/today') as Promise<{ date: string; entry: JournalEntry | null; checksRemaining: number }>;

/** Saves a draft (no AI call). 400 VALIDATION_ERROR for empty or over-long content. */
export const saveJournalToday = (content: string) =>
  http.put('/api/journal/today', { content }) as Promise<{ entry: JournalEntry }>;

/**
 * Checks today's entry. With `content`, the server saves it first. Errors: 404 NOT_FOUND (no entry
 * today), 409 PROFILE_INCOMPLETE, 429 RATE_LIMITED (scope "user" | "service"), 503 AI_UNAVAILABLE.
 */
export const checkJournalToday = (content?: string) =>
  http.post('/api/journal/today/check', content === undefined ? {} : { content }) as Promise<{
    entry: JournalEntry;
    checksRemaining: number;
    xpAwarded: number;
  }>;
