import { http } from './http';

/** One active individual quest with the user's progress (GET /api/quests/user/:userId, task 076). */
export type UserQuest = {
  id: number;
  title: string;
  description: string;
  type: 'individual';
  /** null = any game counts. */
  gameType: string | null;
  goal: number;
  xpReward: number;
  resetType: 'daily' | 'weekly' | 'permanent' | string;
  userProgress: number;
  completed: boolean;
  completedAt?: string | null;
};

/** A quest a game submit advanced (POST /api/games/submit → quests[], task 076). */
export type QuestUpdate = {
  questId: number;
  title: string;
  gameType: string | null;
  progress: number;
  goal: number;
  xpReward: number;
  completed: boolean;
  /** True only on the submit that completed (and paid) the quest. */
  justCompleted: boolean;
};

/** The user's active individual quests, or null when the request failed. */
export async function getUserQuests(userId: string): Promise<UserQuest[] | null> {
  try {
    // The interceptor returns the body; cast like authApi.ts does (http.ts typing baseline).
    const res = (await http.get<{ quests?: UserQuest[] }>(`/api/quests/user/${userId}`)) as unknown as { quests?: UserQuest[] } | null;
    return Array.isArray(res?.quests) ? res.quests : [];
  } catch {
    return null;
  }
}

export type TeamVsQuestRow = {
  questId: number;
  title: string;
  description: string;
  gameType: string | null;
  goal: number;
  xpReward: number;
  leader: 'team' | 'opponent' | 'tied';
  team: {
    progress: number;
    completed: boolean;
    completedAt?: string | null;
    percent: number;
  };
  opponent: {
    progress: number;
    completed: boolean;
    completedAt?: string | null;
    percent: number;
  };
};

export type TeamVsBoard = {
  team?: { id: number; name: string; totalXP: number };
  opponentTeam?: { id: number; name: string; totalXP: number };
  quests: TeamVsQuestRow[];
};

export async function getTeamVsBoard(teamId: number, opponentTeamId: number): Promise<TeamVsBoard | null> {
  try {
    return await http.get<TeamVsBoard>(`/api/quests/team-vs/${teamId}/${opponentTeamId}`);
  } catch {
    return null;
  }
}

export async function incrementTeamQuestProgress(userId: string, gameType: string): Promise<boolean> {
  try {
    await http.post('/api/quests/team/increment', {
      userId: Number(userId),
      gameType,
    });
    return true;
  } catch {
    return false;
  }
}
