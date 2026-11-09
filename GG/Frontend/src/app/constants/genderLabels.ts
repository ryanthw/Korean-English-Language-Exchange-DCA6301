/**
 * Display labels for stored gender values. Values stay English on the server
 * (`config/profile-matching.json` → `genderOptions`); only the label follows the UI language.
 * An unknown value is shown as-is.
 */
const GENDER_LABELS_KO: Record<string, string> = {
  Male: '남성',
  Female: '여성',
  Other: '기타',
};

export function genderLabel(value: string, t: (en: string, ko: string) => string): string {
  const ko = GENDER_LABELS_KO[value];
  return ko ? t(value, ko) : value;
}
