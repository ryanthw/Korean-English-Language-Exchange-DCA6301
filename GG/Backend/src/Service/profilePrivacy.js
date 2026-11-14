/**
 * What another user may see of a UserProfile row (docs/security.md → "Public profile fields",
 * task 044 / D6KELE-73). This is an allow-list: a new column is private until it is added here.
 * `age, gender, profession, mbti, zodiac` are public on Discover cards (a v5 product decision).
 * `interests`, names and the profile image come from their own endpoints.
 */
export const PUBLIC_PROFILE_FIELDS = Object.freeze([
  'id',
  'native_language',
  'target_language',
  'target_language_proficiency',
  'bio',
  'age',
  'gender',
  'profession',
  'mbti',
  'zodiac',
]);

const isRow = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

const toPlain = (profile) => (typeof profile.toJSON === 'function' ? profile.toJSON() : profile);

/** A plain object with only the public fields of `profile`. Non-rows (null, [], a string) are returned unchanged. */
export function publicProfile(profile) {
  if (!isRow(profile)) return profile;
  const plain = toPlain(profile);
  const out = {};
  for (const field of PUBLIC_PROFILE_FIELDS) {
    if (field in plain) out[field] = plain[field];
  }
  return out;
}

/** `profile` as `viewerId` may see it: unchanged for its owner, public fields only for anyone else. */
export function forViewer(profile, viewerId) {
  if (!isRow(profile)) return profile;
  const ownerId = profile.id ?? profile.dataValues?.id;
  if (viewerId != null && ownerId != null && Number(ownerId) === Number(viewerId)) return profile;
  return publicProfile(profile);
}

/** Hidden profiles are only readable by their owner. NULL or blank `visibility` counts as Show, as in the Matchmaking Service. */
export function isHidden(profile) {
  const visibility = profile?.visibility ?? profile?.dataValues?.visibility;
  return typeof visibility === 'string' && visibility.trim() !== '' && visibility !== 'Show';
}
