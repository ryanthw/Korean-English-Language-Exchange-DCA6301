import type { RefObject } from 'react';
import type { EarnedBadge } from '@/api/friendsApi';
import { useLanguage } from '../../context/LanguageContext';
import { Button } from '../ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../ui/dialog';

// Pop-up for badges earned by an action outside a game, such as accepting a friend request
// (task 071, D2). Radix Dialog: focus trap, Esc/overlay close and focus return come built in.
// Badge names and descriptions come from the Badge table, which is English only (task 071 plan).
interface Props {
  badges: EarnedBadge[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /**
   * Where focus goes when the dialog closes. Needed because the Accept button that opened it is
   * removed when the request list refreshes, so Radix would drop focus to <body> (task 071).
   * The element needs tabIndex={-1} if it isn't focusable by itself.
   */
  returnFocusRef?: RefObject<HTMLElement | null>;
}

export function NewBadgesDialog({ badges, open, onOpenChange, returnFocusRef }: Props) {
  const { t } = useLanguage();
  const many = badges.length > 1;
  return (
    <Dialog open={open && badges.length > 0} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto"
        closeLabel={t('Close', '닫기')}
        onCloseAutoFocus={(event) => {
          const target = returnFocusRef?.current;
          if (target?.isConnected) {
            event.preventDefault();
            target.focus();
          }
        }}
      >
        <DialogHeader className="items-center text-center sm:text-center">
          <span aria-hidden="true" className="text-4xl leading-none">🎖️</span>
          <DialogTitle>
            {many ? t('New badges unlocked!', '새 배지를 획득했어요!') : t('New badge unlocked!', '새 배지 획득!')}
          </DialogTitle>
          <DialogDescription>
            {many
              ? t('You earned these badges.', '다음 배지를 획득했어요.')
              : t('You earned a badge.', '배지를 획득했어요.')}
          </DialogDescription>
        </DialogHeader>
        <ul className="flex flex-col gap-2">
          {badges.map((badge) => (
            <li
              key={badge.id}
              className="flex items-center gap-3 rounded-lg border border-accent-gold/30 bg-accent-gold-soft p-3"
            >
              <span aria-hidden="true" className="text-2xl leading-none">{badge.icon || '🏅'}</span>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-foreground break-words">{badge.name}</p>
                {badge.description ? (
                  <p className="text-xs text-muted-foreground break-words">{badge.description}</p>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
        <DialogFooter>
          <Button type="button" onClick={() => onOpenChange(false)}>
            {t('Nice!', '좋아요!')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
