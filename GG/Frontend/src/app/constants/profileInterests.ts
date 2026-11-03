/**
 * Canonical interest labels used on Create profile, Profile, and Games (Discover matching).
 * The client cannot create catalog rows (POST /interests is admin-only), so a new label also needs
 * a backend seed migration named NNseed-*Interests.cjs that exports PROFILE_INTEREST_LABELS
 * (like migrations/28seed-ProfileInterests.cjs). Backend test/profileInterests.test.js fails until then.
 */
export const PROFILE_INTEREST_OPTIONS = [
  'K-pop',
  'Gaming',
  'Cooking',
  'Movies',
  'Sports',
  'Art',
  'Music',
  'Technology',
  'Travel',
  'Anime',
] as const;
