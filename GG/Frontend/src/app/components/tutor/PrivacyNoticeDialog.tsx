import { useLanguage } from '../../context/LanguageContext';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '../ui/alert-dialog';
import { TUTOR_NOTICE } from './privacyNotice';

// First-visit notice (security.md → Notices). Opens before the first session starts; "I understand"
// records the acknowledgement and continues. Escape/overlay can't dismiss it without answering,
// so closing is not "accepted"; use the Cancel route (onCancel) instead.
// `notice` lets the journal (task 064) show its own wording; it defaults to the tutor's.
interface Props {
  open: boolean;
  onAccept: () => void;
  onCancel: () => void;
  notice?: [string, string];
}

export function PrivacyNoticeDialog({ open, onAccept, onCancel, notice = TUTOR_NOTICE }: Props) {
  const { t } = useLanguage();
  return (
    <AlertDialog open={open} onOpenChange={(next) => { if (!next) onCancel(); }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t('Before you start', '시작하기 전에')}</AlertDialogTitle>
          <AlertDialogDescription>{t(...notice)}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex h-9 items-center justify-center rounded-md border px-4 text-sm hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {t('Not now', '나중에')}
          </button>
          <AlertDialogAction onClick={onAccept}>{t('I understand', '이해했어요')}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
