import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseDay,
  parseTime,
  parseSlot,
  nextOccurrence,
  formatInZone,
} from '../src/Service/meetingSchedule.js';

// Wednesday 2026-10-21, 12:00 in New York (EDT, -04:00).
const WED_NOON_NY = new Date('2026-10-21T16:00:00Z');
const NY = 'America/New_York';

/** startsAt/endsAt strings for a slot, as the dashboard shows them. */
const next = (dayOfWeek, startTime, endTime, at, zone) => {
  const occurrence = nextOccurrence({ dayOfWeek, startTime, endTime }, at, zone);
  return occurrence && { startsAt: formatInZone(occurrence.start, zone), endsAt: formatInZone(occurrence.end, zone) };
};

describe('parsing', () => {
  test('day names: full, short and any case', () => {
    assert.equal(parseDay('Monday'), 1);
    assert.equal(parseDay('mon'), 1);
    assert.equal(parseDay('MONDAY'), 1);
    assert.equal(parseDay(' Thursday '), 4);
    assert.equal(parseDay('thu'), 4);
    assert.equal(parseDay('Sunday'), 0);
    assert.equal(parseDay('Mon.'), 1); // Schedule matches on the first 3 letters
  });

  test('junk day names are rejected', () => {
    for (const value of ['Funday', 'mo', '', null, undefined, 3]) assert.equal(parseDay(value), null, String(value));
  });

  test('times: HH:MM and HH:MM:SS', () => {
    assert.equal(parseTime('19:00'), 19 * 3600);
    assert.equal(parseTime('19:00:30'), 19 * 3600 + 30);
    assert.equal(parseTime('7:05'), 7 * 3600 + 5 * 60);
    assert.equal(parseTime('00:00:00'), 0);
  });

  test('junk times are rejected', () => {
    for (const value of ['24:00', '12:60', '12:00:60', 'noon', '', null]) assert.equal(parseTime(value), null, String(value));
  });

  test('a slot with any bad part is null, and so is its occurrence', () => {
    assert.deepEqual(parseSlot({ dayOfWeek: 'Friday', startTime: '19:00:00', endTime: '20:00:00' }), {
      day: 5, start: 19 * 3600, end: 20 * 3600,
    });
    assert.equal(parseSlot({ dayOfWeek: 'Friday', startTime: 'soon', endTime: '20:00' }), null);
    assert.equal(parseSlot({}), null);
    assert.equal(nextOccurrence({ dayOfWeek: 'Someday', startTime: '19:00', endTime: '20:00' }, WED_NOON_NY, NY), null);
  });
});

describe('nextOccurrence in New York', () => {
  test('a slot later this week', () => {
    assert.deepEqual(next('Friday', '19:00:00', '20:00:00', WED_NOON_NY, NY), {
      startsAt: '2026-10-23T19:00:00-04:00',
      endsAt: '2026-10-23T20:00:00-04:00',
    });
  });

  test('later today is today', () => {
    assert.equal(next('Wednesday', '18:00', '19:00', WED_NOON_NY, NY).startsAt, '2026-10-21T18:00:00-04:00');
  });

  test('starting exactly now is today', () => {
    assert.equal(next('Wednesday', '12:00', '13:00', WED_NOON_NY, NY).startsAt, '2026-10-21T12:00:00-04:00');
  });

  test('earlier today is next week', () => {
    assert.equal(next('Wednesday', '08:00', '09:00', WED_NOON_NY, NY).startsAt, '2026-10-28T08:00:00-04:00');
  });

  test('a meeting that has started but not ended is kept until it ends', () => {
    assert.deepEqual(next('Wednesday', '11:30', '12:30', WED_NOON_NY, NY), {
      startsAt: '2026-10-21T11:30:00-04:00',
      endsAt: '2026-10-21T12:30:00-04:00',
    });
    const oneMinuteIn = new Date('2026-10-21T15:01:00Z'); // 11:01 EDT
    assert.equal(next('Wednesday', '11:00', '12:00', oneMinuteIn, NY).startsAt, '2026-10-21T11:00:00-04:00');
  });

  test('at the end time the occurrence is next week', () => {
    const atEnd = new Date('2026-10-21T16:00:00Z'); // 12:00 EDT
    assert.equal(next('Wednesday', '11:00', '12:00', atEnd, NY).startsAt, '2026-10-28T11:00:00-04:00');
  });

  test('an overnight slot is still running just after midnight', () => {
    const thuTwelveTen = new Date('2026-10-22T04:10:00Z'); // Thursday 00:10 EDT
    assert.deepEqual(next('Wednesday', '23:30', '00:30', thuTwelveTen, NY), {
      startsAt: '2026-10-21T23:30:00-04:00',
      endsAt: '2026-10-22T00:30:00-04:00',
    });
    const after = new Date('2026-10-22T04:30:00Z'); // 00:30 EDT, over
    assert.equal(next('Wednesday', '23:30', '00:30', after, NY).startsAt, '2026-10-28T23:30:00-04:00');
  });

  test('a slot that runs past midnight ends the next day', () => {
    assert.deepEqual(next('Friday', '23:00', '01:00', WED_NOON_NY, NY), {
      startsAt: '2026-10-23T23:00:00-04:00',
      endsAt: '2026-10-24T01:00:00-04:00',
    });
  });

  test('the local day counts, not the UTC day (23:30 Monday in New York is Tuesday in UTC)', () => {
    const mondayLateNy = new Date('2026-10-20T03:30:00Z');
    assert.equal(next('Monday', '23:45', '23:59', mondayLateNy, NY).startsAt, '2026-10-19T23:45:00-04:00');
    assert.equal(next('Tuesday', '00:15', '01:00', mondayLateNy, NY).startsAt, '2026-10-20T00:15:00-04:00');
  });
});

describe('nextOccurrence across time zones', () => {
  test('Asia/Seoul: 16:00 UTC Wednesday is 01:00 Thursday', () => {
    assert.equal(next('Thursday', '09:00', '10:00', WED_NOON_NY, 'Asia/Seoul').startsAt, '2026-10-22T09:00:00+09:00');
    assert.equal(next('Wednesday', '20:00', '21:00', WED_NOON_NY, 'Asia/Seoul').startsAt, '2026-10-28T20:00:00+09:00');
  });

  test('Pacific/Auckland, where the local day is ahead of UTC', () => {
    assert.equal(next('Thursday', '10:00', '11:00', WED_NOON_NY, 'Pacific/Auckland').startsAt, '2026-10-22T10:00:00+13:00');
  });

  test('UTC, and an invalid or missing zone falls back to UTC', () => {
    const expected = '2026-10-23T19:00:00+00:00';
    assert.equal(next('Friday', '19:00', '20:00', WED_NOON_NY, 'UTC').startsAt, expected);
    assert.equal(next('Friday', '19:00', '20:00', WED_NOON_NY, 'Not/AZone').startsAt, expected);
    assert.equal(next('Friday', '19:00', '20:00', WED_NOON_NY, null).startsAt, expected);
    assert.equal(next('Friday', '19:00', '20:00', WED_NOON_NY, '').startsAt, expected);
  });

  test('the same slot is a different instant per viewer zone (known v5 limitation)', () => {
    const ny = nextOccurrence({ dayOfWeek: 'Friday', startTime: '19:00', endTime: '20:00' }, WED_NOON_NY, NY);
    const seoul = nextOccurrence({ dayOfWeek: 'Friday', startTime: '19:00', endTime: '20:00' }, WED_NOON_NY, 'Asia/Seoul');
    assert.equal(ny.start.toISOString(), '2026-10-23T23:00:00.000Z');
    assert.equal(seoul.start.toISOString(), '2026-10-23T10:00:00.000Z');
  });
});

describe('nextOccurrence around DST changes (New York)', () => {
  test('the week before US DST ends uses -04:00, the Monday after uses -05:00', () => {
    assert.equal(next('Monday', '10:00', '11:00', WED_NOON_NY, NY).startsAt, '2026-10-26T10:00:00-04:00');
    const wednesdayAfter = new Date('2026-10-28T16:00:00Z');
    assert.deepEqual(next('Monday', '10:00', '11:00', wednesdayAfter, NY), {
      startsAt: '2026-11-02T10:00:00-05:00',
      endsAt: '2026-11-02T11:00:00-05:00',
    });
    const occurrence = nextOccurrence({ dayOfWeek: 'Monday', startTime: '10:00', endTime: '11:00' }, wednesdayAfter, NY);
    assert.equal(occurrence.start.toISOString(), '2026-11-02T15:00:00.000Z');
  });

  test('a slot that spans the fall-back change ends in standard time', () => {
    // Saturday 2026-10-31 23:00 EDT → Sunday 02:00 EST (clocks go back at 02:00 EDT).
    const wednesdayBefore = new Date('2026-10-28T16:00:00Z');
    const occurrence = nextOccurrence({ dayOfWeek: 'Saturday', startTime: '23:00', endTime: '02:00' }, wednesdayBefore, NY);
    assert.equal(formatInZone(occurrence.start, NY), '2026-10-31T23:00:00-04:00');
    assert.equal(formatInZone(occurrence.end, NY), '2026-11-01T02:00:00-05:00');
    assert.equal(occurrence.end - occurrence.start, 4 * 3600 * 1000);
  });

  test('a time in the spring-forward gap moves forward by the gap', () => {
    // 2027-03-14: 02:00 EST jumps to 03:00 EDT, so 02:30 doesn't exist.
    const wednesdayBefore = new Date('2027-03-10T17:00:00Z');
    assert.equal(next('Sunday', '02:30', '03:30', wednesdayBefore, NY).startsAt, '2027-03-14T03:30:00-04:00');
  });
});

describe('formatInZone', () => {
  test('drops milliseconds and writes the zone offset', () => {
    const at = new Date('2026-10-21T16:00:00.789Z');
    assert.equal(formatInZone(at, NY), '2026-10-21T12:00:00-04:00');
    assert.equal(formatInZone(at, 'Asia/Seoul'), '2026-10-22T01:00:00+09:00');
    assert.equal(formatInZone(at, 'UTC'), '2026-10-21T16:00:00+00:00');
    assert.equal(formatInZone(at, 'Asia/Kolkata'), '2026-10-21T21:30:00+05:30');
  });
});
