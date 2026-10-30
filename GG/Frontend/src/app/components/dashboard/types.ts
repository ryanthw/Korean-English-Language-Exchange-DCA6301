// Home Dashboard response types, copied from features/home-dashboard.md → "Integration contract (Sprint 1)".
// Temporary home until D6KELE-24 moves them into api/dashboardApi.ts. Keep them identical to the contract.

export type DashboardRange = '7d' | '30d' | 'all';

/** Any user other than the caller. Never add email, age or other private fields. */
export interface PublicUser { id: number; firstName: string; photo: string | null }

export interface DashboardSummary {
  profile: ProfileSummary;
  learning: LearningStats;
  social: SocialStats;
  streak: Streak;
  trends: Trends;
  milestones: Milestones;
  upcoming: Upcoming;
  recommendations: Recommendation[];   // 0–5, highest priority first
  activity: ActivityItem[];            // 0–20, newest first
}

export interface ProfileSummary {
  firstName: string;
  photo: string | null;                // useraccount.profileImage
  nativeLanguage: string | null;       // UserProfile.native_language
  targetLanguage: string | null;       // UserProfile.target_language
  proficiency: string | null;          // UserProfile.target_language_proficiency
  profileComplete: boolean;            // false if there is no UserProfile row or no target_language
}

export interface LearningStats {
  wordsLearned: number; gamesPlayed: number;
  xp: number; level: number; xpIntoLevel: number; xpPerLevel: number;   // see api.md for xpPerLevel
  avgPronunciationScore: number | null;                                // null until the first drill
}

export interface SocialStats {
  friends: number;                     // accepted FriendRequest rows
  messagesThisWeek: number;            // messages the user sent since Monday 00:00 local time
  callsAndMeetingsThisWeek: number;    // sum of UserDailyActivity.callsCompleted since Monday (local)
  mostActivePartner: PublicUser | null; // current friend with the most messages exchanged (both directions) in the last 30 days
}

export interface Streak { days: number; practicedToday: boolean }

export interface Trends {
  range: DashboardRange; bucket: 'day' | 'week';
  points: { date: string; xpEarned: number; activities: number }[];  // date = day, or Monday of the week
}

export interface Milestones {
  recent: { badgeId: number; name: string; icon: string | null; tier: string; earnedAt: string }[];          // ≤ 3, newest first
  next: { badgeId: number; name: string; icon: string | null; tier: string; progress: number; goal: number }[]; // ≤ 2, highest progress/goal first
}

export interface Upcoming {
  meetings: { id: number; partner: PublicUser; startsAt: string; endsAt: string; topic: string | null }[];  // ≤ 5, next 7 days, soonest first
  pending: {
    friendRequests: number; challenges: number; teamInvites: number; callInvites: number;  // counts of all pending items
    items: PendingItem[];              // ≤ 10 newest friend requests, challenges and team invites (not call invites)
  };
}
export interface PendingItem {
  type: 'friendRequest' | 'challenge' | 'teamInvite';
  id: number;                          // FriendRequest.id / Challenge.id / TeamInvite.id: what the existing accept/decline endpoints take
  from: PublicUser;                    // requester / challenger / inviter
  detail: string | null;               // challenge: gameType; team invite: team name; friend request: null
  createdAt: string;
}

export type RecommendationReason =
  | 'meetingSoon' | 'streakAtRisk' | 'sayHi' | 'tryTutor' | 'findPartner'
  | 'badgeClose' | 'weakPronunciation' | 'questActive' | 'playGameToday';
export interface Recommendation {
  key: string;                         // dismissal key, see the contract's recommendation keys table
  priority: number;                    // 1 (most urgent) … 9
  reasonKey: RecommendationReason;     // the frontend turns this + params into EN/KO text and a button label
  params: Record<string, string | number>;
  action: { route: string };           // SPA route to open
}

export type ActivityEventType =
  | 'message' | 'postcard' | 'friend_request' | 'challenge'
  | 'team_invite' | 'badge_earned' | 'meeting' | 'quest_completed';
export interface ActivityItem {
  id: number; type: ActivityEventType;
  actor: PublicUser | null;            // null for system events (badge earned, quest completed)
  preview: string;                     // ≤ 120 chars, may be ''
  entityType: string; entityId: number | null;
  isRead: boolean; createdAt: string;
}
