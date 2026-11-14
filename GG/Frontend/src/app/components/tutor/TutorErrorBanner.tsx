import { AlertCircle } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { Alert, AlertDescription } from '../ui/alert';
import { Button } from '../ui/button';
import { formatRetryTime, type TutorErrorInfo } from './tutorErrors';

// Friendly AI error banner (ui-spec: 429/503 show a retry message, never a stack trace).
// Copy: task 041 plan D6. "user" limit: retrying won't help until the time passes, so no Retry button.
interface Props {
  error: TutorErrorInfo;
  onRetry?: () => void;
  retrying?: boolean;
}

export function TutorErrorBanner({ error, onRetry, retrying }: Props) {
  const { t, language } = useLanguage();
  const time = formatRetryTime(error.retryAfterSeconds, language);

  let message: string;
  let canRetry = true;
  switch (error.kind) {
    case 'rate-user':
      message = t(
        `You've practiced a lot today! Try again in ${time}.`,
        `오늘 정말 많이 연습했어요! ${time} 후에 다시 시도해 주세요.`,
      );
      canRetry = false;
      break;
    case 'rate-service':
      message = t(
        `The tutor is busy right now, try again in ${time}.`,
        `튜터가 지금 많이 바빠요. ${time} 후에 다시 시도해 주세요.`,
      );
      break;
    case 'unavailable':
      message = t(
        "The tutor isn't available right now. Your message is saved here, so you can try again.",
        '튜터를 지금은 사용할 수 없어요. 입력한 내용은 그대로 있으니 다시 시도해 주세요.',
      );
      break;
    default:
      message = t(
        'Something went wrong. Your message is saved here, so you can try again.',
        '문제가 생겼어요. 입력한 내용은 그대로 있으니 다시 시도해 주세요.',
      );
  }

  return (
    <Alert variant="destructive" role="alert" className="mb-3">
      <AlertCircle aria-hidden />
      <AlertDescription className="flex flex-wrap items-center justify-between gap-2 text-destructive">
        <p className="min-w-0 break-keep">{message}</p>
        {canRetry && onRetry ? (
          <Button type="button" variant="outline" size="sm" onClick={onRetry} disabled={retrying}>
            {t('Retry', '다시 시도')}
          </Button>
        ) : null}
      </AlertDescription>
    </Alert>
  );
}
