import { http } from './http';

// AI Tutor client (docs/api.md → "New endpoints — AI Tutor", Objects block from task 026).
// TEMPORARY MINIMUM (task 031): D6KELE-15 owns this file and had not merged it when the summary and
// vocabulary pages were built. Only the calls those pages need are here. When D6KELE-15 merges,
// keep ITS version of this file and make sure it exports the names used by components/tutor/*.
// The shared http client resolves to the response body, so each call casts to the body type.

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
    /** Proposed for D6KELE-32 (task 031 plan D3): the session bonus part of xpEarned. */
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

export interface TutorSession {
  id: number;
  scenario: { id: number; slug: string; titleEn: string; titleKo: string } | null;
  targetLanguage: string;
  proficiencyLevel: string;
  status: 'active' | 'completed' | 'abandoned';
  messageCount: number;
  xpEarned: number;
  saveHistory: boolean;
  voiceEnabled: boolean;
  /** The recap object, or null (abandoned). May arrive as a JSON string; tutorSummary.ts handles both. */
  summary: TutorSummary | string | null;
  startedAt: string;
  endedAt: string | null;
}

export interface TutorMessage {
  id: number; role: 'user' | 'assistant'; inputMode: 'text' | 'voice' | null;
  content: string; correctedText: string | null; feedback: TutorFeedbackItem[]; createdAt: string;
}

export interface TutorVocabularyItem {
  term: string; translation: string; language: string;
  timesSeen: number; mastered: boolean; lastSeenAt: string;
}

export const getTutorSession = (id: number) =>
  http.get(`/api/tutor/sessions/${id}`) as Promise<{ session: TutorSession; messages: TutorMessage[] }>;

export const createTutorSession = (body: {
  scenarioId: number | null; voiceEnabled?: boolean; saveHistory?: boolean;
}) => http.post('/api/tutor/sessions', body) as Promise<{ session: TutorSession }>;

export const listTutorVocabulary = (mastered?: boolean) =>
  http.get('/api/tutor/vocabulary', {
    params: mastered === undefined ? undefined : { mastered },
  }) as Promise<TutorVocabularyItem[]>;
