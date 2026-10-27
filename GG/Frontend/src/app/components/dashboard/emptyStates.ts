import { useLanguage } from '../../context/LanguageContext';
import type { DashboardSummary } from './types';

// Empty-state copy for every dashboard widget: features/home-dashboard.md → "Empty states".
// D6KELE-18 owns this table; keep it identical to the contract. Korean is a draft until Dr. Kim
// reviews it (ui-spec.md). Widgets decide when they're empty and pick their own icon:
//   const copy = useEmptyStateCopy();
//   <DashboardEmptyState icon={Flame} {...copy.streak} />

/** Widgets with an empty state, keyed by their `DashboardSummary` section. */
export type DashboardWidget = keyof DashboardSummary;

interface Bilingual {
  en: string;
  ko: string;
}

interface EmptyStateEntry {
  message: Bilingual;
  actionLabel: Bilingual;
  actionTo: string;
}

export interface EmptyStateCopy {
  message: string;
  actionLabel: string;
  actionTo: string;
}

const PLAY_A_GAME: Bilingual = { en: 'Play a game', ko: '게임하기' };

export const EMPTY_STATES: Record<DashboardWidget, EmptyStateEntry> = {
  profile: {
    message: { en: 'Complete your profile to get better matches', ko: '프로필을 완성하고 더 잘 맞는 파트너를 만나 보세요' },
    actionLabel: { en: 'Complete profile', ko: '프로필 완성하기' },
    actionTo: '/create-profile',
  },
  learning: {
    message: { en: 'Complete your first game to start tracking progress', ko: '첫 게임을 완료하고 학습 기록을 시작해 보세요' },
    actionLabel: PLAY_A_GAME,
    actionTo: '/games',
  },
  streak: {
    message: { en: 'Practice today to start a streak', ko: '오늘 연습하고 연속 학습을 시작해 보세요' },
    actionLabel: { en: 'Start practicing', ko: '연습 시작하기' },
    actionTo: '/games',
  },
  trends: {
    message: { en: 'Your chart fills in as you practice', ko: '연습할수록 차트가 채워져요' },
    actionLabel: PLAY_A_GAME,
    actionTo: '/games',
  },
  social: {
    message: { en: 'Find a language partner to practice with', ko: '함께 연습할 언어 파트너를 찾아보세요' },
    actionLabel: { en: 'Discover partners', ko: '파트너 찾기' },
    actionTo: '/discover',
  },
  milestones: {
    message: { en: 'Play games to earn your first badge', ko: '게임을 하고 첫 배지를 받아 보세요' },
    actionLabel: PLAY_A_GAME,
    actionTo: '/games',
  },
  upcoming: {
    message: { en: 'No upcoming calls. Schedule one with a partner', ko: '예정된 통화가 없어요. 파트너와 일정을 잡아 보세요' },
    actionLabel: { en: 'Open schedule', ko: '일정 열기' },
    actionTo: '/schedule',
  },
  recommendations: {
    message: { en: "You're all caught up. Try a quick game", ko: '모두 확인했어요. 가볍게 게임 한 판 어때요?' },
    actionLabel: PLAY_A_GAME,
    actionTo: '/games',
  },
  activity: {
    message: { en: 'Nothing new yet. Say hi to a partner', ko: '아직 새 소식이 없어요. 파트너에게 인사해 보세요' },
    actionLabel: { en: 'My partners', ko: '내 파트너' },
    actionTo: '/partners',
  },
};

/** The table translated with `t`. Plain function so it can be tested without React. */
export function emptyStateCopy(t: (en: string, ko: string) => string): Record<DashboardWidget, EmptyStateCopy> {
  const copy = {} as Record<DashboardWidget, EmptyStateCopy>;
  for (const widget of Object.keys(EMPTY_STATES) as DashboardWidget[]) {
    const { message, actionLabel, actionTo } = EMPTY_STATES[widget];
    copy[widget] = {
      message: t(message.en, message.ko),
      actionLabel: t(actionLabel.en, actionLabel.ko),
      actionTo,
    };
  }
  return copy;
}

/** Empty-state props for every widget in the current UI language. */
export function useEmptyStateCopy(): Record<DashboardWidget, EmptyStateCopy> {
  const { t } = useLanguage();
  return emptyStateCopy(t);
}
