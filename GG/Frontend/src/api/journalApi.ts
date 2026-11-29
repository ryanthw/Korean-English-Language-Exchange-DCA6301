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

/** History page size (the contract's default; the server caps `limit` at 50). */
export const JOURNAL_PAGE_SIZE = 20;

/**
 * Past entries, newest first (keyset by entryDate). Pass the previous page's `nextBefore` as
 * `before` for the next page; `nextBefore` is null on the last page. 400 for a bad `before`.
 */
export const listJournalEntries = (params: { before?: string; limit?: number } = {}) =>
  http.get('/api/journal/entries', { params }) as Promise<{ entries: JournalEntrySummary[]; nextBefore: string | null }>;

/** One entry with its saved feedback. 403 FORBIDDEN (someone else's) · 404 NOT_FOUND. */
export const getJournalEntry = (id: number) =>
  http.get(`/api/journal/entries/${id}`) as Promise<{ entry: JournalEntry }>;

/** 204 on success. 403 · 404. */
export const deleteJournalEntry = (id: number) =>
  http.delete(`/api/journal/entries/${id}`).then(() => undefined) as Promise<void>;
