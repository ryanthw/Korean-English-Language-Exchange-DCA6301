import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeTimeZone,
  localDateFor,
  addDays,
  weekStart,
  dateRange,
  secondsUntilMidnight,
} from '../src/Service/localDate.js';

describe('normalizeTimeZone', () => {
  test('keeps valid IANA zones', () => {
    assert.equal(normalizeTimeZone('Asia/Seoul'), 'Asia/Seoul');
    assert.equal(normalizeTimeZone('America/New_York'), 'America/New_York');
    assert.equal(normalizeTimeZone('UTC'), 'UTC');
  });

  test('falls back to UTC for missing or unknown zones', () => {
    for (const tz of [undefined, null, '', '   ', 'Not/AZone', 'EST5EDT-nonsense', 42]) {
      assert.equal(normalizeTimeZone(tz), 'UTC', `zone ${String(tz)}`);
    }
  });
});

describe('localDateFor', () => {
  test('23:30 in New York stays on the New York date, not the next UTC date', () => {
    // 2026-10-21 23:30 EDT = 2026-10-22 03:30 UTC
    const at = new Date('2026-10-22T03:30:00Z');
    assert.equal(localDateFor(at, 'America/New_York'), '2026-10-21');
    assert.equal(localDateFor(at, 'UTC'), '2026-10-22');
  });

  test('00:30 in Seoul is already the next day there', () => {
    // 2026-10-22 00:30 KST = 2026-10-21 15:30 UTC
    const at = new Date('2026-10-21T15:30:00Z');
    assert.equal(localDateFor(at, 'Asia/Seoul'), '2026-10-22');
    assert.equal(localDateFor(at, 'UTC'), '2026-10-21');
  });

  test('uses UTC when the zone is unknown', () => {
    assert.equal(localDateFor(new Date('2026-10-22T03:30:00Z'), 'Mars/Olympus'), '2026-10-22');
  });

  test('handles the night US clocks fall back (2026-11-01)', () => {
    // 01:30 EDT and 01:30 EST both happen on 2026-11-01 in New York.
    assert.equal(localDateFor(new Date('2026-11-01T05:30:00Z'), 'America/New_York'), '2026-11-01');
    assert.equal(localDateFor(new Date('2026-11-01T06:30:00Z'), 'America/New_York'), '2026-11-01');
    // 23:59 EST that evening is still Nov 1 there.
    assert.equal(localDateFor(new Date('2026-11-02T04:59:00Z'), 'America/New_York'), '2026-11-01');
  });

  test('accepts timestamps and ISO strings as well as Dates', () => {
    const ms = Date.parse('2026-10-21T15:30:00Z');
    assert.equal(localDateFor(ms, 'Asia/Seoul'), '2026-10-22');
    assert.equal(localDateFor('2026-10-21T15:30:00Z', 'Asia/Seoul'), '2026-10-22');
  });
});

describe('addDays', () => {
  test('moves forward and back across month and year boundaries', () => {
    assert.equal(addDays('2026-10-31', 1), '2026-11-01');
    assert.equal(addDays('2026-12-31', 1), '2027-01-01');
    assert.equal(addDays('2026-03-01', -1), '2026-02-28');
    assert.equal(addDays('2028-03-01', -1), '2028-02-29'); // leap year
    assert.equal(addDays('2026-10-22', 0), '2026-10-22');
  });
});

describe('weekStart', () => {
  test('returns the Monday on or before the date', () => {
    assert.equal(weekStart('2026-10-19'), '2026-10-19'); // Monday
    assert.equal(weekStart('2026-10-22'), '2026-10-19'); // Thursday
    assert.equal(weekStart('2026-10-25'), '2026-10-19'); // Sunday
    assert.equal(weekStart('2026-10-26'), '2026-10-26'); // next Monday
  });

  test('crosses month and year boundaries', () => {
    assert.equal(weekStart('2026-11-01'), '2026-10-26'); // Sunday, also US DST end
    assert.equal(weekStart('2027-01-01'), '2026-12-28'); // Friday
  });
});

describe('dateRange', () => {
  test('is inclusive on both ends', () => {
    assert.deepEqual(dateRange('2026-10-30', '2026-11-02'), [
      '2026-10-30',
      '2026-10-31',
      '2026-11-01',
      '2026-11-02',
    ]);
  });

  test('a single day and a reversed range', () => {
    assert.deepEqual(dateRange('2026-10-22', '2026-10-22'), ['2026-10-22']);
    assert.deepEqual(dateRange('2026-10-23', '2026-10-22'), []);
  });

  test('spans a year boundary', () => {
    const days = dateRange('2026-12-30', '2027-01-02');
    assert.equal(days.length, 4);
    assert.equal(days.at(-1), '2027-01-02');
  });
});

describe('secondsUntilMidnight', () => {
  test('counts to local midnight in Seoul (no daylight saving)', () => {
    // 2026-11-03 23:30 KST = 14:30Z → 30 minutes.
    assert.equal(secondsUntilMidnight(new Date('2026-11-03T14:30:00Z'), 'Asia/Seoul'), 1800);
  });

  test('counts to local midnight in New York, across the end of daylight saving', () => {
    // 2026-11-01 00:00 EDT = 04:00Z. The next midnight is 2026-11-02 00:00 EST = 05:00Z → 25 h.
    assert.equal(secondsUntilMidnight(new Date('2026-11-01T04:00:00Z'), 'America/New_York'), 25 * 3600);
  });

  test('uses UTC for a missing or invalid time zone', () => {
    assert.equal(secondsUntilMidnight(new Date('2026-11-03T23:00:00Z')), 3600);
    assert.equal(secondsUntilMidnight(new Date('2026-11-03T23:00:00Z'), 'Not/AZone'), 3600);
  });

  test('is at least 1 second', () => {
    assert.equal(secondsUntilMidnight(new Date('2026-11-03T23:59:59.900Z'), 'UTC'), 1);
  });
});
