// The per-user daily AI limit as the browser sees it (api.md → AI rate limiting; task 040).
// The server answers 429 { code: 'RATE_LIMITED', scope: 'user', retryAfterSeconds }.

type Translate = (en: string, ko: string) => string;

/** Seconds until the user's local midnight if `err` is the daily-limit 429; otherwise null. */
export function dailyLimitRetrySeconds(err: unknown): number | null {
  const res = (err as { response?: { status?: number; data?: unknown } } | null)?.response;
  const data = res?.data as { code?: string; scope?: string; retryAfterSeconds?: unknown } | undefined;
  if (res?.status !== 429 || data?.code !== 'RATE_LIMITED') return null;
  const seconds = Number(data.retryAfterSeconds);
  return Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
}

/** "3 hours 20 minutes" / "3시간 20분"; under an hour only minutes; under a minute "less than a minute". */
export function formatRetryAfter(seconds: number, t: Translate): string {
  const totalMinutes = Math.ceil(seconds / 60);
  if (!(seconds > 0)) return t('a little while', '잠시');
  if (seconds < 60) return t('less than a minute', '1분 미만');
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  const parts: string[] = [];
  if (hours > 0) parts.push(t(`${hours} ${hours === 1 ? 'hour' : 'hours'}`, `${hours}시간`));
  if (minutes > 0) parts.push(t(`${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`, `${minutes}분`));
  return parts.join(' ');
}

/** The bilingual message shown on that 429. */
export function dailyLimitMessage(seconds: number, t: Translate): string {
  const time = formatRetryAfter(seconds, t);
  return t(
    `You've reached today's AI limit, try again in ${time}.`,
    `오늘의 AI 사용 한도에 도달했습니다. ${time} 후에 다시 시도해 주세요.`,
  );
}
