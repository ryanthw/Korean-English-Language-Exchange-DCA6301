/**
 * Dropdown options for Create Profile and Edit Profile (D6KELE-117, task 086).
 *
 * `value` is what gets stored. It stays the same English string the backend and matching
 * already use; only the displayed label follows the UI language. Korean labels are drafts
 * for Dr. Kim's review. MBTI types and "UTC" have no `ko` on purpose: they are codes and are
 * shown as-is in both languages (task 086 decision).
 */
export type ProfileOption = { value: string; en: string; ko?: string };

export function optionLabel(o: ProfileOption, t: (en: string, ko: string) => string): string {
  return o.ko ? t(o.en, o.ko) : o.en;
}

const LANGUAGES: ProfileOption[] = [
  { value: 'English', en: 'English', ko: '영어' },
  { value: 'Korean', en: 'Korean', ko: '한국어' },
];

export const NativeLanguageOptions = LANGUAGES;
export const TargetLanguageOptions = LANGUAGES;

// Same Korean as the dashboard profile summary (dashboard/profileSummary.ts).
export const TargetLanguageProficiencyOptions: ProfileOption[] = [
  { value: 'Beginner', en: 'Beginner', ko: '초급' },
  { value: 'Elementary', en: 'Elementary', ko: '초중급' },
  { value: 'Intermediate', en: 'Intermediate', ko: '중급' },
  { value: 'Proficient', en: 'Proficient', ko: '상급' },
  { value: 'Fluent', en: 'Fluent', ko: '유창' },
];

/** Labels come from genderLabel() (constants/genderLabels.ts). */
export const GenderOptions: ProfileOption[] = [
  { value: 'Male', en: 'Male' },
  { value: 'Female', en: 'Female' },
  { value: 'Other', en: 'Other' },
];

export const ProfessionOptions: ProfileOption[] = [
  { value: 'Student', en: 'Student', ko: '학생' },
  { value: 'Education', en: 'Education', ko: '교육' },
  { value: 'Engineering', en: 'Engineering', ko: '공학' },
  { value: 'Retail', en: 'Retail', ko: '소매·유통' },
  { value: 'Finance', en: 'Finance', ko: '금융' },
  { value: 'Law', en: 'Law', ko: '법률' },
  { value: 'Medicine', en: 'Medicine', ko: '의료' },
  { value: 'Scientist', en: 'Scientist', ko: '과학자' },
];

export const ZodiacOptions: ProfileOption[] = [
  { value: 'Aries', en: 'Aries', ko: '양자리' },
  { value: 'Taurus', en: 'Taurus', ko: '황소자리' },
  { value: 'Gemini', en: 'Gemini', ko: '쌍둥이자리' },
  { value: 'Cancer', en: 'Cancer', ko: '게자리' },
  { value: 'Leo', en: 'Leo', ko: '사자자리' },
  { value: 'Virgo', en: 'Virgo', ko: '처녀자리' },
  { value: 'Libra', en: 'Libra', ko: '천칭자리' },
  { value: 'Scorpio', en: 'Scorpio', ko: '전갈자리' },
  { value: 'Sagittarius', en: 'Sagittarius', ko: '궁수자리' },
  { value: 'Capricorn', en: 'Capricorn', ko: '염소자리' },
  { value: 'Aquarius', en: 'Aquarius', ko: '물병자리' },
  { value: 'Pisces', en: 'Pisces', ko: '물고기자리' },
];

export const TimeZoneOptions: ProfileOption[] = [
  { value: 'UTC', en: 'UTC' },
  { value: 'America/New_York', en: 'Eastern (New York)', ko: '미국 동부 (뉴욕)' },
  { value: 'America/Chicago', en: 'Central (Chicago)', ko: '미국 중부 (시카고)' },
  { value: 'America/Denver', en: 'Mountain (Denver)', ko: '미국 산악 (덴버)' },
  { value: 'America/Los_Angeles', en: 'Pacific (LA)', ko: '미국 서부 (LA)' },
  { value: 'Europe/London', en: 'London', ko: '런던' },
  { value: 'Europe/Paris', en: 'Paris', ko: '파리' },
  { value: 'Asia/Seoul', en: 'Seoul', ko: '서울' },
  { value: 'Asia/Tokyo', en: 'Tokyo', ko: '도쿄' },
];

export const MBTIOptions: ProfileOption[] = [
  'INTJ', 'INTP', 'ENTJ', 'ENTP',
  'INFJ', 'INFP', 'ENFJ', 'ENFP',
  'ISTJ', 'ISFJ', 'ESTJ', 'ESFJ',
  'ISTP', 'ISFP', 'ESTP', 'ESFP',
].map((type) => ({ value: type, en: type }));

export const VisibilityOptions: ProfileOption[] = [
  { value: 'Show', en: 'Show', ko: '공개' },
  { value: 'Hide', en: 'Hide', ko: '비공개' },
];

export const LearningGoalOptions: ProfileOption[] = [
  { value: 'Conversational fluency', en: 'Conversational fluency', ko: '유창한 회화' },
  { value: 'Business/Professional', en: 'Business/Professional', ko: '비즈니스/업무' },
  { value: 'Travel preparation', en: 'Travel preparation', ko: '여행 준비' },
  { value: 'Academic study', en: 'Academic study', ko: '학업' },
  { value: 'Cultural appreciation', en: 'Cultural appreciation', ko: '문화 이해' },
  { value: 'K-pop/K-drama fan', en: 'K-pop/K-drama fan', ko: 'K-pop/K-드라마 팬' },
];

export const CommunicationStyleOptions: ProfileOption[] = [
  { value: 'Text-heavy', en: 'Text-heavy', ko: '주로 텍스트' },
  { value: 'Voice/Video preferred', en: 'Voice/Video preferred', ko: '음성/영상 선호' },
  { value: 'Mixed', en: 'Mixed', ko: '혼합' },
  { value: 'Casual/Fun', en: 'Casual/Fun', ko: '가볍고 재미있게' },
  { value: 'Structured/Formal', en: 'Structured/Formal', ko: '체계적/격식 있게' },
];
