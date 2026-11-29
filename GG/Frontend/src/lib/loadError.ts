import { dailyLimitMessage, dailyLimitRetrySeconds } from "../app/utils/aiLimit.ts";

// Turns a rejected request into text that is safe to show (task 056). It NEVER returns
// `err.message` or the server's `error` string: those can be raw SQL, stack traces or English-only.

type Translate = (en: string, ko: string) => string;

interface MaybeHttpError {
  response?: { status?: number; data?: unknown };
}

/** Friendly, bilingual message for a failed request; `fallback` is the page-specific text. */
export function friendlyLoadError(err: unknown, t: Translate, fallback: string): string {
  const res = (err as MaybeHttpError | null)?.response;
  const data = res?.data as { code?: string; scope?: string } | undefined;
  const code = data?.code;
  const sharedQuota = data?.scope === "service";

  // aiLimit treats any RATE_LIMITED 429 as the daily limit, so the shared-quota scope is excluded first.
  const limitSeconds = sharedQuota ? null : dailyLimitRetrySeconds(err);
  if (limitSeconds !== null) return dailyLimitMessage(limitSeconds, t);

  if (res?.status === 429 || code === "RATE_LIMITED") {
    return t(
      "The AI is busy right now. Please try again in a little while.",
      "AI가 지금 많이 바빠요. 잠시 후에 다시 시도해 주세요.",
    );
  }
  if (res?.status === 503 || code === "AI_UNAVAILABLE") {
    return t(
      "This isn't available right now. Please try again in a moment.",
      "지금은 사용할 수 없어요. 잠시 후에 다시 시도해 주세요.",
    );
  }
  return fallback;
}

/**
 * For action results (a toast after Save, Invite, Schedule…). The server's own 4xx message is kept
 * when it is a short plain string, because it explains what the user can fix ("already in a team").
 * 5xx, network errors, Axios boilerplate ("Request failed with status code 500") and long text
 * (stack traces, SQL) are replaced by `fallback`.
 */
export function actionErrorMessage(err: unknown, t: Translate, fallback: string): string {
  const res = (err as MaybeHttpError | null)?.response;
  const status = res?.status;
  if (status !== undefined && status >= 400 && status < 500 && status !== 429) {
    const data = res?.data as { message?: unknown; error?: unknown } | undefined;
    const text = [data?.message, data?.error].find((v): v is string => typeof v === "string" && v.trim() !== "");
    if (text && text.length <= 160 && !/\n|\bat \S+:\d+|SQL|Sequelize/i.test(text)) return text.trim();
  }
  return friendlyLoadError(err, t, fallback);
}
