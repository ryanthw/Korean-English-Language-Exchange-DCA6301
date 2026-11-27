import { useId } from 'react';
import { useLanguage } from '../context/LanguageContext';
import { genderLabel } from '../constants/genderLabels';

interface PreferredPartnerGenderSelectProps {
  /** Stored value, or '' for "No preference". */
  value: string;
  onChange: (value: string) => void;
  /** `genderOptions` from the options endpoint; missing when it failed to load. */
  options: string[] | undefined;
}

/**
 * Optional "preferred partner gender" dropdown for Create/Edit Profile.
 * It only nudges match ranking; nobody is hidden. '' means "No preference" (sent as null).
 */
export function PreferredPartnerGenderSelect({ value, onChange, options }: PreferredPartnerGenderSelectProps) {
  const { t } = useLanguage();
  const id = useId();
  const helpId = `${id}-help`;

  // Keep a stored value the list doesn't contain (e.g. options failed to load),
  // so saving the form doesn't silently clear it.
  const choices = [...(options ?? [])];
  if (value && !choices.includes(value)) choices.push(value);

  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium text-foreground mb-2">
        {t('Preferred partner gender', '선호하는 파트너 성별')}
        <span className="text-xs text-muted-foreground font-normal ml-1">{t('(optional)', '(선택)')}</span>
      </label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-describedby={helpId}
        className="w-full px-4 py-3 rounded-lg border border-border focus:outline-none focus:ring-2 focus:ring-accent-blue/50"
      >
        <option value="">{t('No preference', '선호 없음')}</option>
        {choices.map((g) => (
          <option key={g} value={g}>{genderLabel(g, t)}</option>
        ))}
      </select>
      <p id={helpId} className="text-xs text-muted-foreground mt-1">
        {t('Used to rank suggestions. Nobody is hidden from you.', '추천 순위에만 사용되며, 누구도 숨겨지지 않습니다.')}
      </p>
    </div>
  );
}
