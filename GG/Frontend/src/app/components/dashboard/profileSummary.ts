// Display logic for the Profile summary card, kept out of the component so it can be
// unit-tested once the frontend has a test runner (docs/development.md → "Writing tests").

type Translate = (en: string, ko: string) => string;

// The values Create/Edit Profile store (task 008 plan, finding 4), keyed in lower case.
const LANGUAGES: Record<string, [en: string, ko: string]> = {
  english: ['English', '영어'],
  korean: ['Korean', '한국어'],
};

// Korean labels are drafts for Dr. Kim's review (task 008 plan, D5).
const PROFICIENCIES: Record<string, [en: string, ko: string]> = {
  beginner: ['Beginner', '초급'],
  elementary: ['Elementary', '초중급'],
  intermediate: ['Intermediate', '중급'],
  proficient: ['Proficient', '상급'],
  fluent: ['Fluent', '유창'],
};

/** Case-insensitive lookup. Unknown values (older v5 rows) render as stored; null or blank → null. */
function label(table: Record<string, [string, string]>, value: string | null | undefined, t: Translate): string | null {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  if (!trimmed) return null;
  // hasOwn, so a stored value like "constructor" isn't matched against Object.prototype.
  const key = trimmed.toLowerCase();
  const known = Object.hasOwn(table, key) ? table[key] : undefined;
  return known ? t(known[0], known[1]) : trimmed;
}

/** "Korean" / "한국어" for a stored language name. */
export function languageLabel(value: string | null | undefined, t: Translate): string | null {
  return label(LANGUAGES, value, t);
}

/** "Intermediate" / "중급" for a stored proficiency level. */
export function proficiencyLabel(value: string | null | undefined, t: Translate): string | null {
  return label(PROFICIENCIES, value, t);
}

/**
 * "Hi, Alex" / "Alex님, 안녕하세요" split around the name, so a long name can be truncated
 * without cutting off the rest of the greeting (Korean puts the name first). A blank
 * firstName gives a nameless greeting in `before`.
 */
export function greetingParts(
  firstName: string | null | undefined,
  t: Translate,
): { before: string; name: string; after: string } {
  const name = typeof firstName === 'string' ? firstName.trim() : '';
  if (!name) return { before: t('Hi there', '안녕하세요'), name: '', after: '' };
  return { before: t('Hi, ', ''), name, after: t('', '님, 안녕하세요') };
}
