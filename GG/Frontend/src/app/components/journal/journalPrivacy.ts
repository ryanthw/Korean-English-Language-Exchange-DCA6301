// First-visit privacy notice for the journal (task 059 → security.md, Notices). Same mechanism as
// the tutor's (tutor/privacyNotice.ts) with its own key, so acknowledging one doesn't hide the other.
// English: task 059 draft. Korean: TODO(Dr. Kim) review, modelled on the approved tutor wording.
// The acknowledgement is a per-user, per-device convenience, so localStorage is fine; it may throw
// (private window, blocked site data), in which case the notice simply shows again.

export const JOURNAL_NOTICE: [string, string] = [
  "Your journal entries are checked by Google's Gemini AI. Please don't share personal information such as your full name, phone number, or address.",
  '일기는 Google의 Gemini AI가 검사합니다. 실명, 전화번호, 주소 등 개인정보는 공유하지 마세요.',
];

const key = (userId: string | null | undefined) => `lm_journal_notice_ack_v1:${userId ?? 'anon'}`;

export function hasAcknowledgedJournalNotice(userId: string | null | undefined): boolean {
  try {
    return localStorage.getItem(key(userId)) === '1';
  } catch {
    return false;
  }
}

export function acknowledgeJournalNotice(userId: string | null | undefined): void {
  try {
    localStorage.setItem(key(userId), '1');
  } catch {
    // not remembered; the notice shows again next time
  }
}
