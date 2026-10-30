import type { SocialStats } from './types';

// Display logic for the Social stats card, kept out of the component so it can be
// unit-tested once the frontend has a test runner (docs/development.md → "Writing tests").

/**
 * Empty when the user has no friends yet (features/home-dashboard.md → Empty states), even if
 * they have messages or a most active partner: chats don't need a friendship (task 017, D2).
 */
export function isSocialEmpty(data: Pick<SocialStats, 'friends'>): boolean {
  return data.friends === 0;
}
