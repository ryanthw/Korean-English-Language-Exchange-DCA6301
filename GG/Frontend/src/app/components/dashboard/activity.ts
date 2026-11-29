import type { Tone } from '../ui/tone';
import type { ActivityEventType, ActivityItem } from './types';

// Pure helpers for ActivityFeed (task 023, D6KELE-50). No React, and "now" is always passed in,
// so they can be tested once the frontend has a test runner.

type Translate = (en: string, ko: string) => string;

const KNOWN_TYPES: readonly ActivityEventType[] = [
  'message', 'postcard', 'friend_request', 'challenge', 'team_invite', 'badge_earned', 'meeting', 'quest_completed',
];

/** Whether the frontend knows how to show this type. Unknown types are skipped (plan D7). */
export function isKnownType(type: string): type is ActivityEventType {
  return (KNOWN_TYPES as readonly string[]).includes(type);
}

/** Events about something the user did themselves: no actor, an icon instead of an avatar. */
export function isSystemEvent(type: ActivityEventType): boolean {
  return type === 'badge_earned' || type === 'quest_completed';
}

/** Accent for the event's dot (task 051): social = blue, games = green, achievements = gold. Exhaustive on purpose. */
export const ACTIVITY_TONE: Record<ActivityEventType, Tone> = {
  message: 'blue',
  postcard: 'blue',
  friend_request: 'blue',
  meeting: 'blue',
  challenge: 'green',
  team_invite: 'green',
  badge_earned: 'gold',
  quest_completed: 'gold',
};

/** Where a click goes (ticket). A message without an actor (deleted account) has no chat, so → partners (D6). */
export function activityRoute(item: ActivityItem): string {
  switch (item.type) {
    case 'message':
      return item.actor ? `/chat/${item.actor.id}` : '/partners';
    case 'postcard':
      return '/postcards';
    case 'friend_request':
      return '/partners';
    case 'meeting':
      return '/schedule';
    case 'challenge':
    case 'team_invite':
    case 'badge_earned':
    case 'quest_completed':
      return '/games';
  }
}

/** Challenge previews are the backend's gameType key; known keys get their name (D5). */
export function gameName(key: string, t: Translate): string {
  switch (key) {
    case 'term-matching':
      return t('Term Matching', '용어 매칭');
    case 'grammar-quiz':
      return t('Grammar Quiz', '문법 퀴즈');
    case 'pronunciation-drill':
      return t('Pronunciation Drill', '발음 연습');
    default:
      return key;
  }
}

/** Free-text previews get their own line; the others are part of the sentence (D4). */
export function showsPreview(item: ActivityItem): boolean {
  return (item.type === 'message' || item.type === 'postcard' || item.type === 'meeting') && item.preview.trim() !== '';
}

/**
 * The row's sentence. `name` (bold) always comes first in both languages, so it's split out;
 * it's null for system events. Returns null for an unknown type (skipped).
 */
export function activitySentence(item: ActivityItem, t: Translate): { name: string | null; rest: string } | null {
  if (!isKnownType(item.type)) return null;
  const detail = item.preview.trim();
  if (item.type === 'badge_earned') {
    return { name: null, rest: detail ? t(`You earned the ${detail} badge`, `${detail} 배지를 받았어요`) : t('You earned a badge', '배지를 받았어요') };
  }
  if (item.type === 'quest_completed') {
    return { name: null, rest: detail ? t(`You completed the quest “${detail}”`, `“${detail}” 퀘스트를 완료했어요`) : t('You completed a quest', '퀘스트를 완료했어요') };
  }

  const name = item.actor?.firstName?.trim() || t('Someone', '누군가'); // D6: deleted account
  const ko = (rest: string) => (item.actor ? `님이 ${rest}` : `가 ${rest}`); // 누군가 takes 가, a name takes 님이
  switch (item.type) {
    case 'message':
      return { name, rest: t(' sent you a message', ko('메시지를 보냈어요')) };
    case 'postcard':
      return { name, rest: t(' sent you a postcard', ko('엽서를 보냈어요')) };
    case 'friend_request':
      return { name, rest: t(' sent you a friend request', ko('친구 요청을 보냈어요')) };
    case 'challenge': {
      if (!detail) return { name, rest: t(' challenged you', ko('도전을 보냈어요')) };
      const game = gameName(detail, t);
      return { name, rest: t(` challenged you to ${game}`, ko(`${game} 도전을 보냈어요`)) };
    }
    case 'team_invite':
      return detail
        ? { name, rest: t(` invited you to ${detail}`, ko(`${detail} 팀에 초대했어요`)) }
        : { name, rest: t(' invited you to a team', ko('팀에 초대했어요')) };
    case 'meeting':
      return { name, rest: t(' scheduled a call with you', ko('통화 일정을 잡았어요')) };
  }
}

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

/**
 * "just now" under a minute, then "20 minutes ago", "yesterday", "3 days ago" (and the Korean forms)
 * from Intl.RelativeTimeFormat. A future time (clock skew) reads as "just now". '' if unparsable.
 */
export function formatRelativeTime(iso: string, now: number, language: string): string {
  const at = Date.parse(iso);
  if (Number.isNaN(at)) return '';
  const diff = now - at;
  if (diff < MINUTE_MS) return language === 'ko' ? '방금' : 'just now';
  const rtf = new Intl.RelativeTimeFormat(language === 'ko' ? 'ko-KR' : 'en-US', { numeric: 'auto' });
  if (diff < HOUR_MS) return rtf.format(-Math.floor(diff / MINUTE_MS), 'minute');
  if (diff < DAY_MS) return rtf.format(-Math.floor(diff / HOUR_MS), 'hour');
  if (diff < 7 * DAY_MS) return rtf.format(-Math.floor(diff / DAY_MS), 'day');
  if (diff < 30 * DAY_MS) return rtf.format(-Math.floor(diff / (7 * DAY_MS)), 'week');
  return rtf.format(-Math.floor(diff / (30 * DAY_MS)), 'month');
}

/** Whether an item shows as read: read on the server, or marked here and not rolled back (D2). */
export function isItemRead(item: ActivityItem, readIds: ReadonlySet<number>): boolean {
  return item.isRead || readIds.has(item.id);
}

/** Ids of the rows still unread (what "Mark all as read" sends: ≤ 20, inside the endpoint's 1–50). */
export function unreadIds(items: readonly ActivityItem[], readIds: ReadonlySet<number>): number[] {
  return items.filter((item) => !isItemRead(item, readIds)).map((item) => item.id);
}
