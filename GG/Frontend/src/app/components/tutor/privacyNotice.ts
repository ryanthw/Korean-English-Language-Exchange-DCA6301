// First-visit privacy notice (security.md → Notices; wording approved 2026-10-11, Korean approved by Dr. Kim 2026-11-13).
// The acknowledgement is a per-user, per-device convenience, so localStorage is fine; it may throw
// (private window, blocked site data), in which case the notice simply shows again.

export const TUTOR_NOTICE: [string, string] = [
  "Your conversations with the AI Tutor are processed by Google's Gemini AI. Please don't share personal information such as your full name, phone number, or address.",
  'AI 튜터와의 대화는 Google의 Gemini AI가 처리합니다. 실명, 전화번호, 주소 등 개인정보는 공유하지 마세요.',
];

const key = (userId: string | null | undefined) => `lm_tutor_notice_ack_v1:${userId ?? 'anon'}`;

export function hasAcknowledgedNotice(userId: string | null | undefined): boolean {
  try {
    return localStorage.getItem(key(userId)) === '1';
  } catch {
    return false;
  }
}

export function acknowledgeNotice(userId: string | null | undefined): void {
  try {
    localStorage.setItem(key(userId), '1');
  } catch {
    // not remembered; the notice shows again next time
  }
}
