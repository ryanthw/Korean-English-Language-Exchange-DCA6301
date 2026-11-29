// Display logic for the tutor summary and vocabulary pages, kept out of the components so it can be
// unit-tested once the frontend has a test runner (docs/development.md → "Writing tests").
import type { TutorFeedbackType, TutorSession, TutorSummary } from '../../../api/tutor';

type Translate = (en: string, ko: string) => string;

export type SummaryViewState = 'redirectActive' | 'abandoned' | 'ready';

/** Which screen a session gets. A completed session with no usable recap shows the empty state. */
export function summaryViewState(session: Pick<TutorSession, 'status' | 'summary'>): SummaryViewState {
  if (session.status === 'active') return 'redirectActive';
  if (session.status === 'abandoned' || session.summary == null) return 'abandoned';
  return safeSummary(session.summary) ? 'ready' : 'abandoned';
}

const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const num = (v: unknown): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) ? v : undefined;
const TYPES: TutorFeedbackType[] = ['grammar', 'vocabulary', 'spelling'];

export interface SafeSummary {
  learnerMessages?: number;
  durationMinutes?: number;
  xpEarned?: number;
  bonusXp?: number;
  corrections: Record<TutorFeedbackType, number>;
  newVocabulary: { term: string; translation: string }[];
  commonMistakes: { type: TutorFeedbackType; pattern: string; note: string; original: string; suggestion: string }[];
  tips: string[];
}

/** Parses a string summary and fills every missing field, so nothing renders as undefined. null = unusable. */
export function safeSummary(raw: TutorSummary | string | null | undefined): SafeSummary | null {
  let s: unknown = raw;
  if (typeof s === 'string') {
    try { s = JSON.parse(s); } catch { return null; }
  }
  if (!s || typeof s !== 'object' || Array.isArray(s)) return null;
  const o = s as TutorSummary;
  const corrections = { grammar: 0, vocabulary: 0, spelling: 0 };
  for (const k of TYPES) corrections[k] = num(o.stats?.corrections?.[k]) ?? 0;
  const list = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
  return {
    learnerMessages: num(o.stats?.learnerMessages),
    durationMinutes: num(o.stats?.durationMinutes),
    xpEarned: num(o.stats?.xpEarned),
    // Missing in recaps written before task 072, which then show the total only.
    bonusXp: num(o.stats?.bonusXp),
    corrections,
    newVocabulary: list<{ term?: unknown; translation?: unknown }>(o.newVocabulary)
      .map((w) => ({ term: str(w?.term), translation: str(w?.translation) }))
      .filter((w) => w.term),
    commonMistakes: list<NonNullable<TutorSummary['commonMistakes']>[number]>(o.commonMistakes)
      .map((m) => ({
        type: TYPES.includes(m?.type) ? m.type : 'grammar',
        pattern: str(m?.pattern),
        note: str(m?.note),
        original: str(m?.example?.original),
        suggestion: str(m?.example?.suggestion),
      }))
      .filter((m) => m.original || m.suggestion),
    tips: list<unknown>(o.tips).map(str).filter(Boolean),
  };
}

/** Grammar / 문법, Word choice / 어휘, Spelling / 철자 (tutor-scenarios.md 5.4). */
export function feedbackTypeLabel(type: TutorFeedbackType, t: Translate): string {
  if (type === 'vocabulary') return t('Word choice', '어휘');
  if (type === 'spelling') return t('Spelling', '철자');
  return t('Grammar', '문법');
}

export function correctionsLine(c: Record<TutorFeedbackType, number>, t: Translate): string {
  return t(
    `Corrections this session: Grammar ${c.grammar} · Word choice ${c.vocabulary} · Spelling ${c.spelling}`,
    `이번 세션 교정: 문법 ${c.grammar} · 어휘 ${c.vocabulary} · 철자 ${c.spelling}`,
  );
}

/** "seen 2×" / "2회 확인" */
export function seenLabel(n: number, t: Translate): string {
  return t(`seen ${n}×`, `${n}회 확인`);
}

/** Localized date, or '' for a missing/invalid value. */
export function formatLastSeen(iso: string | null | undefined, language: 'en' | 'ko'): string {
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(language === 'ko' ? 'ko-KR' : 'en-US', { year: 'numeric', month: 'short', day: 'numeric' });
}

/** Router state for the summary's level-up banner, or undefined when /end reported no level crossed (task 072). */
export function levelUpState(levelBefore: unknown, levelAfter: unknown): { levelUp: { from: number; to: number } } | undefined {
  const from = num(levelBefore);
  const to = num(levelAfter);
  return from !== undefined && to !== undefined && to > from ? { levelUp: { from, to } } : undefined;
}

/** "+34 XP", or null when the value is missing. */
export function xpLabel(xp: number | undefined): string | null {
  return xp === undefined ? null : `+${xp} XP`;
}

export function sessionTitle(session: Pick<TutorSession, 'scenario'>, t: Translate): string {
  return session.scenario ? t(session.scenario.titleEn, session.scenario.titleKo) : t('Free conversation', '자유 대화');
}
