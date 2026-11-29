import { Gamepad2, GraduationCap, Mail, NotebookPen, PhoneCall, Search, UserRound, Users, type LucideIcon } from 'lucide-react';

// Dashboard quick links (features/home-dashboard.md → "Quick links (D6KELE-17)"), in contract order.
// Labels reuse the v5 DashboardHome wording (task 020, plan D1). Every `to` must be a route in routes.tsx.

export interface QuickLink {
  to: string;
  icon: LucideIcon;
  /** [English, 한국어] for t(). */
  label: [string, string];
}

export const QUICK_LINKS: QuickLink[] = [
  { to: '/discover', icon: Search, label: ['Discover partners', '파트너 찾기'] },
  { to: '/partners', icon: Users, label: ['My friends', '내 친구'] },
  { to: '/schedule', icon: PhoneCall, label: ['Calls & meetings', '통화 · 미팅'] },
  { to: '/games', icon: Gamepad2, label: ['Games', '게임'] },
  { to: '/postcards', icon: Mail, label: ['Postcards', '엽서'] },
  { to: '/tutor', icon: GraduationCap, label: ['AI Tutor', 'AI 튜터'] },
  { to: '/journal', icon: NotebookPen, label: ['Journal', '일기'] },
  { to: '/view-profile', icon: UserRound, label: ['Your profile', '내 프로필'] },
];
