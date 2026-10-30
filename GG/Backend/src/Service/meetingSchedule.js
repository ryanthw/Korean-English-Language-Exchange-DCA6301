// Next occurrence of a weekly MeetingModel slot (task 007, D6KELE-23; home-dashboard.md →
// Integration contract → "Meeting times"). A slot is a day name plus wall-clock start/end
// times with no date or zone. It is read in the viewer's IANA zone, so the wall-clock time is
// the same one the Schedule page shows. (Unlike Schedule, which shows today's slot all day,
// a meeting that has started gives next week's occurrence.) Pure functions, no DB.
import { normalizeTimeZone, localDateFor, addDays } from './localDate.js';

const DAY_NAMES = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const DAY_SECONDS = 24 * 60 * 60;

const formatters = new Map();

function partsFormatter(timeZone) {
  let formatter = formatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    formatters.set(timeZone, formatter);
  }
  return formatter;
}

/** Wall-clock fields of `instant` in `timeZone`, as numbers. */
function wallClock(instant, timeZone) {
  const fields = {};
  for (const { type, value } of partsFormatter(timeZone).formatToParts(instant)) {
    if (type !== 'literal') fields[type] = Number(value);
  }
  return fields;
}

/** The zone's UTC offset at `instant`, in ms (New York in summer: -4 h). */
function offsetMs(instant, timeZone) {
  const f = wallClock(instant, timeZone);
  const asUtc = Date.UTC(f.year, f.month - 1, f.day, f.hour, f.minute, f.second);
  return asUtc - Math.floor(instant.getTime() / 1000) * 1000;
}

/**
 * The instant at which the wall clock in `timeZone` shows `dateStr` ('YYYY-MM-DD') +
 * `seconds` after midnight. The offset is re-checked once for DST. A time that doesn't
 * exist (spring-forward gap) moves forward by the gap, e.g. 02:30 → 03:30.
 */
export function localToInstant(dateStr, seconds, timeZone) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const guess = Date.UTC(y, m - 1, d, 0, 0, seconds);
  const firstOffset = offsetMs(new Date(guess), timeZone);
  const first = guess - firstOffset;
  const secondOffset = offsetMs(new Date(first), timeZone);
  if (secondOffset === firstOffset) return new Date(first);
  const second = guess - secondOffset;
  if (offsetMs(new Date(second), timeZone) === secondOffset) return new Date(second);
  return new Date(Math.max(first, second));
}

/** 0 (Sunday) … 6 (Saturday) for 'Monday', 'mon', 'MONDAY', …; null if unrecognized. */
export function parseDay(value) {
  if (typeof value !== 'string') return null;
  const name = value.trim().toLowerCase();
  if (name.length < 3) return null;
  // First three letters, like Schedule's normalizeMeetingDayName ('Mon.' works there too).
  const prefix = name.slice(0, 3);
  const index = DAY_NAMES.findIndex((day) => day.startsWith(prefix));
  return index === -1 ? null : index;
}

/** Seconds after midnight for 'HH:MM' or 'HH:MM:SS'; null if invalid. */
export function parseTime(value) {
  if (typeof value !== 'string') return null;
  const match = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(value.trim());
  if (!match) return null;
  const [hours, minutes, seconds = 0] = match.slice(1).map((part) => (part === undefined ? 0 : Number(part)));
  if (hours > 23 || minutes > 59 || seconds > 59) return null;
  return hours * 3600 + minutes * 60 + seconds;
}

/** `{ day, start, end }` (day index, seconds after midnight) or null if any part is invalid. */
export function parseSlot({ dayOfWeek, startTime, endTime } = {}) {
  const day = parseDay(dayOfWeek);
  const start = parseTime(startTime);
  const end = parseTime(endTime);
  if (day === null || start === null || end === null) return null;
  return { day, start, end };
}

/**
 * The current or next occurrence of the slot, read in `timeZone` (UTC if invalid or unset):
 * `{ start, end }` as Dates, or null for an unparseable slot. An occurrence is kept until
 * its end, so `start` may be in the past while the meeting is running (task 013 review,
 * supersedes task 007 Q1). end ≤ start means the slot runs past midnight, so it ends the next day.
 */
export function nextOccurrence(slot, at = new Date(), timeZone = 'UTC') {
  const parsed = parseSlot(slot);
  if (!parsed) return null;
  const zone = normalizeTimeZone(timeZone);
  const now = new Date(at);
  const today = localDateFor(now, zone);

  // Offset -1: a slot that crossed midnight may still be running.
  // Offset 7 is the same weekday next week, so the loop always finds one.
  for (let offset = -1; offset <= 7; offset += 1) {
    const date = addDays(today, offset);
    if (new Date(`${date}T00:00:00Z`).getUTCDay() !== parsed.day) continue;
    const start = localToInstant(date, parsed.start, zone);
    const endDate = parsed.end > parsed.start ? date : addDays(date, 1);
    const end = localToInstant(endDate, parsed.end % DAY_SECONDS, zone);
    if (end <= now) continue;
    return { start, end };
  }
  return null;
}

const pad = (n) => String(n).padStart(2, '0');

/** ISO-8601 with the zone's offset, e.g. '2026-10-21T19:00:00-04:00' (UTC: '+00:00'). */
export function formatInZone(date, timeZone = 'UTC') {
  const zone = normalizeTimeZone(timeZone);
  const instant = new Date(date);
  const f = wallClock(instant, zone);
  const offsetMinutes = Math.round(offsetMs(instant, zone) / 60000);
  const sign = offsetMinutes < 0 ? '-' : '+';
  const abs = Math.abs(offsetMinutes);
  return `${f.year}-${pad(f.month)}-${pad(f.day)}T${pad(f.hour)}:${pad(f.minute)}:${pad(f.second)}`
    + `${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
}
