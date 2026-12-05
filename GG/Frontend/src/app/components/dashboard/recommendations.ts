import type { Tone } from '../ui/tone';
import type { Recommendation, RecommendationReason } from './types';

// Copy for the "For you" cards (features/home-dashboard.md → Recommendation keys and params, task 018).
// Plain functions so they can be checked without React. Korean is a draft for Dr. Kim's review.

type Translate = (en: string, ko: string) => string;
type Params = Recommendation['params'];

export interface CardCopy {
  text: string;
  buttonLabel: string;
}

/**
 * `criteriaType` → activity noun, for badgeClose ("2 more Term Matching games"). `ko` puts the count
 * with the counter that fits the noun: 회 for plays, 명 for friends, 개 for quests, and 3레벨.
 */
const ACTIVITY_NOUNS: Record<string, { one: string; many: string; ko: (n: number) => string }> = {
  games_played: { one: 'game', many: 'games', ko: (n) => `게임 ${n}회` },
  term_matching_played: { one: 'Term Matching game', many: 'Term Matching games', ko: (n) => `용어 매칭 ${n}회` },
  grammar_quiz_played: { one: 'Grammar Quiz', many: 'Grammar Quizzes', ko: (n) => `문법 퀴즈 ${n}회` },
  pronunciation_played: { one: 'Pronunciation Drill', many: 'Pronunciation Drills', ko: (n) => `발음 연습 ${n}회` },
  perfect_score: { one: 'perfect score', many: 'perfect scores', ko: (n) => `만점 ${n}회` },
  level_reached: { one: 'level', many: 'levels', ko: (n) => `${n}레벨` },
  friends_count: { one: 'friend', many: 'friends', ko: (n) => `친구 ${n}명` },
  quests_completed: { one: 'quest', many: 'quests', ko: (n) => `퀘스트 ${n}개` },
};

/**
 * Accent of a card's icon chip (task 051). Orange = needs attention soon (streak, the call about to
 * start), blue = social, green = practice, gold = achievements, purple = AI Tutor. Exhaustive on purpose.
 */
export const RECOMMENDATION_TONE: Record<RecommendationReason, Tone> = {
  meetingSoon: 'orange',
  streakAtRisk: 'orange',
  sayHi: 'blue',
  findPartner: 'blue',
  tryTutor: 'purple',
  badgeClose: 'gold',
  questActive: 'gold',
  playGameToday: 'green',
  weakPronunciation: 'green',
  journalToday: 'green', // a checked journal entry is practice (task 063)
};

const str = (v: string | number | undefined): string | null => (v === undefined || v === '' ? null : String(v));

/**
 * The text and button label for a card, or null when the card can't be shown: an unknown `reasonKey`
 * (a newer backend) or a missing required param. Callers skip those cards.
 */
export function buildCardCopy(rec: Recommendation, t: Translate): CardCopy | null {
  const p: Params = rec.params ?? {};
  const reason = rec.reasonKey as RecommendationReason;
  switch (reason) {
    case 'meetingSoon': {
      const name = str(p.name);
      const hours = Number(p.hours);
      if (!name || !Number.isFinite(hours)) return null;
      return {
        text: t(
          `Your call with ${name} is in ${hours === 1 ? '1 hour' : `${hours} hours`}`,
          `${name}님과의 통화가 ${hours}시간 후에 있어요`,
        ),
        buttonLabel: t('Open schedule', '일정 열기'),
      };
    }
    case 'streakAtRisk': {
      const days = str(p.days);
      if (!days) return null;
      return {
        text: t(`Practice today to keep your ${days}-day streak`, `오늘 연습하고 ${days}일 연속 기록을 이어가세요`),
        buttonLabel: t('Play a game', '게임하기'),
      };
    }
    case 'sayHi': {
      const name = str(p.name);
      if (!name) return null;
      return { text: t(`Say hi to ${name}`, `${name}님에게 인사해 보세요`), buttonLabel: t('Open chat', '채팅 열기') };
    }
    case 'tryTutor':
      return { text: t('Practice with the AI Tutor', 'AI 튜터와 연습해 보세요'), buttonLabel: t('Start', '시작하기') };
    case 'findPartner':
      return {
        text: t('Find a language partner', '언어 파트너를 찾아보세요'),
        buttonLabel: t('Discover partners', '파트너 찾기'),
      };
    case 'badgeClose': {
      const badge = str(p.badge);
      const remaining = Number(p.remaining);
      if (!badge || !Number.isFinite(remaining)) return null;
      const noun = ACTIVITY_NOUNS[String(p.criteriaType ?? '')];
      const text = noun
        ? t(
            `${remaining} more ${remaining === 1 ? noun.one : noun.many} to earn ${badge}`,
            `${badge} 배지까지 ${noun.ko(remaining)} 남았어요`,
          )
        : t(`${remaining} more to earn ${badge}`, `${badge} 배지까지 ${remaining}회 남았어요`);
      return { text, buttonLabel: t('Play a game', '게임하기') };
    }
    case 'weakPronunciation': {
      // score is drill completion %, not accuracy, so the copy doesn't claim accuracy.
      const score = str(p.score);
      if (!score) return null;
      return {
        text: t(
          `You completed ${score}% of your recent pronunciation drills. Try another drill.`,
          `최근 발음 연습을 ${score}% 완료했어요. 한 번 더 해 볼까요?`,
        ),
        buttonLabel: t('Practice', '연습하기'),
      };
    }
    case 'questActive': {
      const quest = str(p.quest);
      const progress = str(p.progress);
      const goal = str(p.goal);
      if (!quest || !progress || !goal) return null;
      return {
        text: t(`${quest}: ${progress} of ${goal} done`, `${quest}: ${goal}개 중 ${progress}개 완료`),
        buttonLabel: t('See quest', '퀘스트 보기'),
      };
    }
    case 'playGameToday':
      return { text: t('Play a game today', '오늘 게임 한 판 해 보세요'), buttonLabel: t('Play a game', '게임하기') };
    case 'journalToday':
      return { text: t("Write today's journal entry", '오늘의 일기를 써 보세요'), buttonLabel: t('Write', '쓰기') };
    default:
      return null;
  }
}

/** The cards to show: received order kept, locally dismissed keys removed. */
export function visibleRecommendations(data: Recommendation[] | undefined, hiddenKeys: ReadonlySet<string>): Recommendation[] {
  return (data ?? []).filter((r) => !hiddenKeys.has(r.key));
}
