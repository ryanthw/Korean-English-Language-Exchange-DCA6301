import type { TutorSession } from '../../../api/tutor';

// Pure helpers for the /tutor history list (task 041 plan D8).

export const HISTORY_PAGE_SIZE = 20;

/** Active sessions reopen the chat; finished ones open the recap page (D6KELE-63). */
export function sessionLink(session: Pick<TutorSession, 'id' | 'status'>): string {
  return session.status === 'active' ? `/tutor/${session.id}` : `/tutor/${session.id}/summary`;
}

/** `?before=` for the next page: the id of the last (oldest) session shown. */
export function nextBefore(sessions: Pick<TutorSession, 'id'>[]): number | undefined {
  return sessions.length ? sessions[sessions.length - 1].id : undefined;
}

/** A full page means there may be more; a short page is the end. */
export function hasMorePages(pageLength: number, limit = HISTORY_PAGE_SIZE): boolean {
  return pageLength >= limit;
}

/** Appends a page, ignoring ids already shown (a session started meanwhile shifts pages). */
export function appendSessions<T extends { id: number }>(current: T[], page: T[]): T[] {
  const seen = new Set(current.map((s) => s.id));
  return [...current, ...page.filter((s) => !seen.has(s.id))];
}

export const STATUS_LABEL: Record<TutorSession['status'], [string, string]> = {
  active: ['In progress', '진행 중'],
  completed: ['Completed', '완료'],
  abandoned: ['Not finished', '미완료'],
};

/** Session title in the UI language; free conversation has no scenario. */
export function sessionTitle(session: Pick<TutorSession, 'scenario'>, lang: 'en' | 'ko'): string {
  if (!session.scenario) return lang === 'ko' ? '자유 대화' : 'Free conversation';
  return lang === 'ko' ? session.scenario.titleKo : session.scenario.titleEn;
}

/** Scenario difficulty, easiest first. Unknown values sort last. */
export const DIFFICULTY_ORDER = ['Beginner', 'Elementary', 'Intermediate', 'Proficient', 'Fluent'];

/** [English, 한국어 draft for Dr. Kim] */
export const DIFFICULTY_LABEL: Record<string, [string, string]> = {
  Beginner: ['Beginner', '초급'],
  Elementary: ['Elementary', '초중급'],
  Intermediate: ['Intermediate', '중급'],
  Proficient: ['Proficient', '중고급'],
  Fluent: ['Fluent', '고급'],
};

/** Groups scenarios by difficulty in DIFFICULTY_ORDER, keeping the server's order inside a group. */
export function groupByDifficulty<T extends { difficulty: string }>(items: T[]): { difficulty: string; items: T[] }[] {
  const rank = (d: string) => {
    const i = DIFFICULTY_ORDER.indexOf(d);
    return i === -1 ? DIFFICULTY_ORDER.length : i;
  };
  const groups = new Map<string, T[]>();
  for (const item of items) groups.set(item.difficulty, [...(groups.get(item.difficulty) ?? []), item]);
  return [...groups.entries()]
    .sort((a, b) => rank(a[0]) - rank(b[0]))
    .map(([difficulty, list]) => ({ difficulty, items: list }));
}
