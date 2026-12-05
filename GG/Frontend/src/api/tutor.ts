import { http } from './http';

// AI Tutor client (docs/api.md → "New endpoints — AI Tutor" and its Objects block, task 026).
// The shared http client resolves to the response body (its interceptor returns response.data),
// so each call casts to the body type, as authApi does. Errors are axios errors; use
// readTutorError() to get the { code, message, retryAfterSeconds, scope } body.
// Never add systemPrompt, contextSummary, tokenCount or userId: the server never returns them.

export type TutorFeedbackType = 'grammar' | 'vocabulary' | 'spelling';

export interface TutorFeedbackItem {
  type: TutorFeedbackType; original: string; suggestion: string; note: string;
}

export interface TutorSummary {
  version?: number;
  scenario?: { slug: string; titleEn: string; titleKo: string } | null;
  targetLanguage?: string;
  proficiencyLevel?: string;
  stats?: {
    learnerMessages?: number; durationMinutes?: number; xpEarned?: number;
    /** The session bonus inside xpEarned (task 072). Missing in recaps written before it. */
    bonusXp?: number;
    corrections?: Partial<Record<TutorFeedbackType, number>>;
  };
  newVocabulary?: { term: string; translation: string; timesSeen?: number }[];
  commonMistakes?: {
    type: TutorFeedbackType; pattern: string; note: string;
    example: { original: string; suggestion: string };
  }[];
  tips?: string[];
}

export type TutorDifficulty = 'Beginner' | 'Intermediate' | 'Advanced' | string;

export interface TutorScenario {
  id: number; slug: string;
  titleEn: string; titleKo: string;
  descriptionEn: string; descriptionKo: string;
  targetLanguage: string;
  difficulty: TutorDifficulty;
}

export type TutorSessionStatus = 'active' | 'completed' | 'abandoned';

export interface TutorSession {
  id: number;
  scenario: { id: number; slug: string; titleEn: string; titleKo: string } | null;
  targetLanguage: string;
  proficiencyLevel: string;
  status: TutorSessionStatus;
  /** Counts learner messages. */
  messageCount: number;
  xpEarned: number;
  saveHistory: boolean;
  voiceEnabled: boolean;
  /** The recap object, or null (abandoned). May arrive as a JSON string; tutorSummary.ts handles both. */
  summary: TutorSummary | string | null;
  startedAt: string;
  endedAt: string | null;
}

export type TutorInputMode = 'text' | 'voice';

export interface TutorMessage {
  id: number; role: 'user' | 'assistant'; inputMode: TutorInputMode | null;
  content: string; correctedText: string | null; feedback: TutorFeedbackItem[]; createdAt: string;
}

export interface TutorVocabularyItem {
  term: string; translation: string; language: string;
  timesSeen: number; mastered: boolean; lastSeenAt: string;
}

export interface TutorNewWord { term: string; translation: string }

export interface SendTutorMessageBody {
  content: string; inputMode: TutorInputMode; speechDurationMs?: number;
}

export interface SendTutorMessageResult {
  userMessage: TutorMessage; reply: TutorMessage; newVocabulary: TutorNewWord[]; xpEarned: number;
}

/** Error body for 4xx/5xx (api.md → Conventions, "AI rate limiting"). */
export interface TutorErrorBody {
  code?: string; message?: string;
  /** 429 only. */
  retryAfterSeconds?: number;
  /** 429 only: "user" = the learner's own daily limit, "service" = the shared Gemini quota. */
  scope?: 'user' | 'service';
}

/** Pulls the HTTP status and error body out of a rejected tutor call. */
export function readTutorError(error: unknown): { status: number | null; body: TutorErrorBody } {
  const res = (error as { response?: { status?: number; data?: unknown } } | null)?.response;
  const data = res?.data;
  return {
    status: typeof res?.status === 'number' ? res.status : null,
    body: data && typeof data === 'object' ? (data as TutorErrorBody) : {},
  };
}

export const listScenarios = () =>
  http.get('/api/tutor/scenarios') as Promise<TutorScenario[]>;

/** scenarioId null = free conversation. Resolves to the session and the tutor's opening line. */
export const createTutorSession = (body: {
  scenarioId: number | null; voiceEnabled?: boolean; saveHistory?: boolean;
}) => http.post('/api/tutor/sessions', body) as Promise<{ session: TutorSession; openingMessage?: TutorMessage }>;

/** Newest first. `before` is a session id (the last one of the previous page). */
export const listTutorSessions = (params: { limit?: number; before?: number } = {}) =>
  http.get('/api/tutor/sessions', { params }) as Promise<TutorSession[]>;

export const getTutorSession = (id: number) =>
  http.get(`/api/tutor/sessions/${id}`) as Promise<{ session: TutorSession; messages: TutorMessage[] }>;

export const sendTutorMessage = (id: number, body: SendTutorMessageBody) =>
  http.post(`/api/tutor/sessions/${id}/messages`, body) as Promise<SendTutorMessageResult>;

/** At least one field. D6KELE-31 uses it for voiceEnabled, the chat header for saveHistory. */
export const updateSession = (id: number, body: { voiceEnabled?: boolean; saveHistory?: boolean }) =>
  http.patch(`/api/tutor/sessions/${id}`, body) as Promise<{ session: TutorSession }>;

/**
 * Completes the session. 409 if not active. A completed session also returns the account level
 * before this session's XP and after it (task 072); an abandoned one doesn't.
 */
export const endSession = (id: number) =>
  http.post(`/api/tutor/sessions/${id}/end`) as Promise<{ session: TutorSession; levelBefore?: number; levelAfter?: number }>;

export const deleteSession = (id: number) =>
  http.delete(`/api/tutor/sessions/${id}`) as Promise<void>;

export const listTutorVocabulary = (mastered?: boolean) =>
  http.get('/api/tutor/vocabulary', {
    params: mastered === undefined ? undefined : { mastered },
  }) as Promise<TutorVocabularyItem[]>;
