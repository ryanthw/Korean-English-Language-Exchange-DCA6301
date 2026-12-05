import { Gamepad2, GraduationCap, Mail, NotebookPen, PhoneCall, Search, UserRound, Users, type LucideIcon } from 'lucide-react';

// Dashboard quick links (features/home-dashboard.md → "Quick links (D6KELE-17)"), in contract order.
// Labels reuse the v5 DashboardHome wording (task 020, plan D1). Every `to` must be a route in routes.tsx.

import type { Tone } from '../ui/tone';

export interface QuickLink {
  to: string;
  icon: LucideIcon;
  /** [English, 한국어] for t(). */
  label: [string, string];
  /** Color of the icon: the family of the link's section (task 051). */
  tone: Tone;
}

export const QUICK_LINKS: QuickLink[] = [
  { to: '/discover', icon: Search, label: ['Discover partners', '파트너 찾기'], tone: 'blue' },
  { to: '/partners', icon: Users, label: ['My friends', '내 친구'], tone: 'blue' },
  { to: '/schedule', icon: PhoneCall, label: ['Calls & meetings', '통화 · 미팅'], tone: 'blue' },
  { to: '/games', icon: Gamepad2, label: ['Games', '게임'], tone: 'green' },
  { to: '/postcards', icon: Mail, label: ['Postcards', '엽서'], tone: 'blue' },
  { to: '/tutor', icon: GraduationCap, label: ['AI Tutor', 'AI 튜터'], tone: 'purple' },
  // Green = practice: a checked journal entry counts toward the streak (task 063).
  { to: '/journal', icon: NotebookPen, label: ['Journal', '일기'], tone: 'green' },
  { to: '/view-profile', icon: UserRound, label: ['Your profile', '내 프로필'], tone: 'blue' },
];
