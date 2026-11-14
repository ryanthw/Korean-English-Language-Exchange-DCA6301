// Calendar-date helpers for per-user "local day" logic (dashboard progress, streaks).
// A local date is a 'YYYY-MM-DD' string in the user's IANA time zone
// (UserProfile.default_time_zone). Date arithmetic works on those strings in UTC,
// so DST changes never shift a day.

const DEFAULT_TIME_ZONE = 'UTC';
const DAY_MS = 24 * 60 * 60 * 1000;

const formatters = new Map();

function formatterFor(timeZone) {
  let formatter = formatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    formatters.set(timeZone, formatter);
  }
  return formatter;
}

/** Returns timeZone if it's a valid IANA zone, otherwise 'UTC'. */
export function normalizeTimeZone(timeZone) {
  if (typeof timeZone !== 'string' || timeZone.trim() === '') return DEFAULT_TIME_ZONE;
  try {
    formatterFor(timeZone.trim());
    return timeZone.trim();
  } catch {
    return DEFAULT_TIME_ZONE;
  }
}

/** The calendar date ('YYYY-MM-DD') of the instant `at` in `timeZone` (UTC if invalid or unset). */
export function localDateFor(at = new Date(), timeZone = DEFAULT_TIME_ZONE) {
  const parts = formatterFor(normalizeTimeZone(timeZone)).formatToParts(new Date(at));
  const get = (type) => parts.find((p) => p.type === type).value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

function toUtcMs(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

function fromUtcMs(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}

/** dateStr plus `days` calendar days (negative to go back). */
export function addDays(dateStr, days) {
  return fromUtcMs(toUtcMs(dateStr) + days * DAY_MS);
}

/** The Monday on or before dateStr. */
export function weekStart(dateStr) {
  const dayOfWeek = new Date(toUtcMs(dateStr)).getUTCDay(); // 0 = Sunday
  return addDays(dateStr, -((dayOfWeek + 6) % 7));
}

/** Every date from start to end, inclusive. Empty if start is after end. */
export function dateRange(start, end) {
  const dates = [];
  for (let ms = toUtcMs(start), last = toUtcMs(end); ms <= last; ms += DAY_MS) {
    dates.push(fromUtcMs(ms));
  }
  return dates;
}

function zoneOffsetMs(at, timeZone) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
  }).formatToParts(at);
  const get = (type) => Number(parts.find((p) => p.type === type).value);
  const wallClockAsUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
  return wallClockAsUtc - Math.floor(at.getTime() / 1000) * 1000;
}

/**
 * Seconds from `at` until the next midnight in `timeZone` (UTC if invalid or unset), at least 1.
 * Used for retryAfterSeconds of daily limits (api.md → AI rate limiting).
 */
export function secondsUntilMidnight(at = new Date(), timeZone = DEFAULT_TIME_ZONE) {
  const zone = normalizeTimeZone(timeZone);
  const instant = new Date(at);
  const [y, m, d] = addDays(localDateFor(instant, zone), 1).split('-').map(Number);
  const midnightAsUtc = Date.UTC(y, m - 1, d);
  // The offset at midnight can differ from now's on a daylight-saving day, so look it up twice.
  let midnight = midnightAsUtc - zoneOffsetMs(instant, zone);
  midnight = midnightAsUtc - zoneOffsetMs(new Date(midnight), zone);
  return Math.max(1, Math.ceil((midnight - instant.getTime()) / 1000));
}
