import { useCallback, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { useLanguage } from '../../context/LanguageContext';
import { useAuth } from '../../context/AuthContext';
import { acceptFriendRequest, rejectFriendRequest, type EarnedBadge } from '@/api/friendsApi';
import { acceptChallengeApi, declineChallengeApi } from '@/api/challengesApi';
import { acceptTeamInvite, declineTeamInvite } from '@/api/teamsApi';
import type { PendingItem } from './types';
import { pendingItemKey } from './upNext';

export type PendingAction = 'accept' | 'decline';

type RunResult = { ok: boolean; newBadges: EarnedBadge[] };
const result = (ok: boolean, newBadges: EarnedBadge[] = []): RunResult => ({ ok, newBadges });

// The six API functions fail in three different ways (throw / false / null). Normalize to `ok`.
// Accepting a friend request can also earn badges (task 071); other actions return none.
async function run(item: PendingItem, action: PendingAction, userId: string): Promise<RunResult> {
  const accept = action === 'accept';
  try {
    switch (item.type) {
      case 'friendRequest':
        if (accept) return result(true, (await acceptFriendRequest(item.id, userId))?.newBadges ?? []);
        await rejectFriendRequest(item.id, userId);
        return result(true);
      case 'challenge':
        return result(await (accept ? acceptChallengeApi : declineChallengeApi)(String(item.id), userId));
      case 'teamInvite':
        return result(accept ? (await acceptTeamInvite(item.id, userId)) !== null : await declineTeamInvite(item.id, userId));
    }
  } catch {
    return result(false);
  }
}

/** Inline Accept/Decline for "Up next" pending rows (task 019). */
export function useUpNextActions(onChanged?: () => void) {
  const { t } = useLanguage();
  const { userId } = useAuth();
  const navigate = useNavigate();
  // The ref blocks a second click in the same tick, before the state update has re-rendered.
  const inFlight = useRef(new Set<string>());
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());
  // Rows whose request succeeded. The card hides them at once (AC1), so they can't be sent again
  // while the parent refetches; the refetched data no longer has them either.
  const [handled, setHandled] = useState<ReadonlySet<string>>(new Set());
  // Badges the last friend accept earned, for the pop-up (task 071).
  const [newBadges, setNewBadges] = useState<EarnedBadge[]>([]);

  const act = useCallback(
    async (item: PendingItem, action: PendingAction) => {
      const key = pendingItemKey(item);
      if (!userId || inFlight.current.has(key)) return;
      inFlight.current.add(key);
      setBusy(new Set(inFlight.current));
      const accept = action === 'accept';
      try {
        const { ok, newBadges: earned } = await run(item, action, userId);
        if (!ok) {
          toast.error(
            accept
              ? t('Could not accept. Please try again.', '수락하지 못했습니다. 다시 시도해 주세요.')
              : t('Could not decline. Please try again.', '거절하지 못했습니다. 다시 시도해 주세요.'),
            { id: key },
          );
          return;
        }
        setHandled((prev) => new Set(prev).add(key));
        switch (item.type) {
          case 'friendRequest':
            toast.success(accept ? t('Request accepted', '요청을 수락했습니다') : t('Request declined', '요청을 거절했습니다'), { id: key });
            if (earned.length) setNewBadges(earned);
            break;
          case 'challenge':
            if (accept) {
              toast.success(t('Challenge accepted', '대결을 수락했습니다'), {
                id: key,
                duration: 8000,
                action: { label: t('Play now', '지금 플레이'), onClick: () => navigate('/games') },
              });
            } else {
              toast.success(t('Challenge declined', '대결을 거절했습니다'), { id: key });
            }
            break;
          case 'teamInvite':
            toast.success(
              accept ? t('Team invite accepted', '팀 초대를 수락했습니다') : t('Team invite declined', '팀 초대를 거절했습니다'),
              { id: key },
            );
            break;
        }
        onChanged?.();
      } finally {
        inFlight.current.delete(key);
        setBusy(new Set(inFlight.current));
      }
    },
    [userId, t, navigate, onChanged],
  );

  const isBusy = useCallback((item: PendingItem) => busy.has(pendingItemKey(item)), [busy]);
  const isHandled = useCallback((item: PendingItem) => handled.has(pendingItemKey(item)), [handled]);

  const clearNewBadges = useCallback(() => setNewBadges([]), []);

  return { act, isBusy, isHandled, newBadges, clearNewBadges };
}
