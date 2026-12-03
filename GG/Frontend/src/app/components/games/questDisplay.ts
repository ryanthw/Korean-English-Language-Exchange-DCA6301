// Pure display rules for the Quests view (task 076, D6KELE-80). No React, so they can be unit-tested.
import type { UserQuest } from '@/api/questsApi';

export type SoloGameKind = 'vocab' | 'grammar' | 'pronunciation';
type Translate = (en: string, ko: string) => string;

const ratio = (progress: number, goal: number) => (goal > 0 ? progress / goal : 0);

/** 0–100 for the progress bar. */
export function questPercent(progress: number, goal: number): number {
  const p = Math.max(0, Number(progress) || 0);
  const g = Math.max(1, Number(goal) || 1);
  return Math.min(100, Math.round((p / g) * 100));
}

/**
 * Plan D9: open quests first, closest to done first (the dashboard's rule 8 order), then
 * completed ones. Ties: smaller goal, then id.
 */
export function sortQuests(quests: readonly UserQuest[]): UserQuest[] {
  return [...quests].sort(
    (a, b) =>
      Number(a.completed) - Number(b.completed) ||
      ratio(b.userProgress, b.goal) - ratio(a.userProgress, a.goal) ||
      a.goal - b.goal ||
      a.id - b.id
  );
}

/** The solo game a quest's "Play" button starts; any-game quests start Term Matching. */
export function soloGameForQuest(gameType: string | null): SoloGameKind {
  if (gameType === 'grammar-quiz') return 'grammar';
  if (gameType === 'pronunciation-drill') return 'pronunciation';
  return 'vocab';
}

export function gameTypeLabel(gameType: string | null, t: Translate): string {
  if (gameType === 'term-matching') return t('Term Matching', '단어 매칭');
  if (gameType === 'grammar-quiz') return t('Grammar Quiz', '문법 퀴즈');
  if (gameType === 'pronunciation-drill') return t('Pronunciation Drill', '발음 드릴');
  return t('Any game', '모든 게임');
}

export function resetLabel(resetType: string, t: Translate): string {
  if (resetType === 'daily') return t('Daily', '매일');
  if (resetType === 'weekly') return t('Weekly', '매주');
  return t('One-time', '1회');
}

/** What a completed quest says instead of progress ("Done today" for daily quests). */
export function completedLabel(resetType: string, t: Translate): string {
  if (resetType === 'daily') return t('Done today', '오늘 완료');
  if (resetType === 'weekly') return t('Done this week', '이번 주 완료');
  return t('Completed', '완료');
}

export function openQuestCount(quests: readonly UserQuest[] | null): number {
  return (quests ?? []).filter((q) => !q.completed).length;
}
