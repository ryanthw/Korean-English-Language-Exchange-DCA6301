import { Mic } from 'lucide-react';
import { useLanguage } from '../../../context/LanguageContext';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '../../ui/alert-dialog';
import { VOICE_LABELS } from './voiceMessages';
import type { TutorVoice } from './useTutorVoice';

// The notice before the first microphone use (security.md → Notices; task 037 plan D6).
// "Continue" starts listening in the same click, so the browser's permission prompt follows.
export function MicNoticeDialog({ voice }: { voice: TutorVoice }) {
  const { t } = useLanguage();
  return (
    <AlertDialog open={voice.noticeOpen} onOpenChange={(open) => !open && voice.dismissNotice()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="flex items-center justify-center gap-2 break-keep sm:justify-start">
            <Mic className="size-5 shrink-0" aria-hidden />
            {t(...VOICE_LABELS.noticeTitle)}
          </AlertDialogTitle>
          <AlertDialogDescription className="break-keep">{t(...VOICE_LABELS.noticeBody)}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t(...VOICE_LABELS.noticeCancel)}</AlertDialogCancel>
          <AlertDialogAction onClick={voice.acceptNotice}>{t(...VOICE_LABELS.noticeContinue)}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
