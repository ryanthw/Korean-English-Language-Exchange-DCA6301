/**
 * UserProfile fields only the owner may see (task 027, docs/security.md). Endpoints that return
 * whole profile rows pass them through here before answering.
 *
 * This is a deny-list: a new private column must be added here. D6KELE-73 tracks moving the
 * profile reads to an allow-list of public fields.
 */
export const PRIVATE_PROFILE_FIELDS = Object.freeze(['preferred_partner_gender']);

const isRow = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

/**
 * A plain copy of `profile` without the private fields. Works on raw mysql2 rows and on
 * Sequelize instances (via toJSON, so included associations are kept). Anything that isn't a
 * row (null, [], a string) is returned unchanged.
 */
export function withoutPrivateFields(profile) {
  if (!isRow(profile)) return profile;
  const plain = typeof profile.toJSON === 'function' ? profile.toJSON() : { ...profile };
  for (const field of PRIVATE_PROFILE_FIELDS) delete plain[field];
  return plain;
}

/** `profile` as `viewerId` may see it: unchanged for its owner, without private fields for anyone else. */
export function forViewer(profile, viewerId) {
  if (!isRow(profile)) return profile;
  const ownerId = profile.id ?? profile.dataValues?.id;
  if (viewerId != null && ownerId != null && Number(ownerId) === Number(viewerId)) return profile;
  return withoutPrivateFields(profile);
}
