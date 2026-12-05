// Profile dropdown options: stored values unchanged, labels follow the UI language (D6KELE-117, task 086).
import { describe, expect, it } from 'vitest';
import * as opts from './profileOptions';

const en = (e: string) => e;
const ko = (_e: string, k: string) => k;

describe('profile dropdown options', () => {
  it('stores the same English values as before task 086', () => {
    const values = (list: opts.ProfileOption[]) => list.map((o) => o.value);
    expect(values(opts.NativeLanguageOptions)).toEqual(['English', 'Korean']);
    expect(values(opts.TargetLanguageOptions)).toEqual(['English', 'Korean']);
    expect(values(opts.TargetLanguageProficiencyOptions)).toEqual(['Beginner', 'Elementary', 'Intermediate', 'Proficient', 'Fluent']);
    expect(values(opts.GenderOptions)).toEqual(['Male', 'Female', 'Other']);
    expect(values(opts.ProfessionOptions)).toEqual(['Student', 'Education', 'Engineering', 'Retail', 'Finance', 'Law', 'Medicine', 'Scientist']);
    expect(values(opts.ZodiacOptions)).toEqual(['Aries', 'Taurus', 'Gemini', 'Cancer', 'Leo', 'Virgo', 'Libra', 'Scorpio', 'Sagittarius', 'Capricorn', 'Aquarius', 'Pisces']);
    expect(values(opts.TimeZoneOptions)).toEqual(['UTC', 'America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles', 'Europe/London', 'Europe/Paris', 'Asia/Seoul', 'Asia/Tokyo']);
    expect(values(opts.MBTIOptions)).toEqual(['INTJ', 'INTP', 'ENTJ', 'ENTP', 'INFJ', 'INFP', 'ENFJ', 'ENFP', 'ISTJ', 'ISFJ', 'ESTJ', 'ESFJ', 'ISTP', 'ISFP', 'ESTP', 'ESFP']);
    expect(values(opts.VisibilityOptions)).toEqual(['Show', 'Hide']);
    expect(values(opts.LearningGoalOptions)).toEqual(['Conversational fluency', 'Business/Professional', 'Travel preparation', 'Academic study', 'Cultural appreciation', 'K-pop/K-drama fan']);
    expect(values(opts.CommunicationStyleOptions)).toEqual(['Text-heavy', 'Voice/Video preferred', 'Mixed', 'Casual/Fun', 'Structured/Formal']);
  });

  it('has a Korean label for every option except MBTI types, UTC and gender (genderLabel)', () => {
    const translated = [
      opts.NativeLanguageOptions, opts.TargetLanguageProficiencyOptions, opts.ProfessionOptions,
      opts.ZodiacOptions, opts.TimeZoneOptions, opts.VisibilityOptions,
      opts.LearningGoalOptions, opts.CommunicationStyleOptions,
    ].flat().filter((o) => o.value !== 'UTC');
    for (const o of translated) expect(o.ko, o.value).toBeTruthy();
    for (const o of [...opts.MBTIOptions, { value: 'UTC', en: 'UTC' }]) {
      expect(opts.optionLabel(o, ko)).toBe(o.value);
    }
  });

  it('optionLabel picks the label for the UI language', () => {
    const o = opts.TimeZoneOptions.find((x) => x.value === 'Asia/Seoul')!;
    expect(opts.optionLabel(o, en)).toBe('Seoul');
    expect(opts.optionLabel(o, ko)).toBe('서울');
  });
});
