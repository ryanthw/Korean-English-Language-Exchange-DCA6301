import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { emptySocialStats, shapeSocialStats, weekWindow } from '../src/Service/socialStatsService.js';

describe('weekWindow', () => {
  test('Monday morning in New York: this Monday, from 00:00 EDT (04:00 UTC)', () => {
    const w = weekWindow(new Date('2026-10-26T12:00:00Z'), 'America/New_York');
    assert.equal(w.monday, '2026-10-26');
    assert.equal(w.since.toISOString(), '2026-10-26T04:00:00.000Z');
  });

  test('Sunday 23:30 in New York still belongs to the previous week (AC1)', () => {
    const w = weekWindow(new Date('2026-10-26T03:30:00Z'), 'America/New_York');
    assert.equal(w.monday, '2026-10-19');
    assert.equal(w.since.toISOString(), '2026-10-19T04:00:00.000Z');
  });

  test('across the DST change: the week after starts at 00:00 EST (05:00 UTC)', () => {
    // Clocks go back on Sunday 2026-11-01.
    assert.equal(weekWindow(new Date('2026-11-01T16:00:00Z'), 'America/New_York').since.toISOString(), '2026-10-26T04:00:00.000Z');
    assert.equal(weekWindow(new Date('2026-11-02T13:00:00Z'), 'America/New_York').since.toISOString(), '2026-11-02T05:00:00.000Z');
  });

  test('Seoul: Monday 01:00 KST is still Sunday in UTC, but the week starts Monday 00:00 KST', () => {
    const w = weekWindow(new Date('2026-10-25T16:00:00Z'), 'Asia/Seoul');
    assert.equal(w.monday, '2026-10-26');
    assert.equal(w.since.toISOString(), '2026-10-25T15:00:00.000Z');
  });

  test('a missing or invalid zone falls back to UTC', () => {
    for (const zone of [undefined, null, 'Not/AZone']) {
      const w = weekWindow(new Date('2026-10-28T12:00:00Z'), zone);
      assert.equal(w.monday, '2026-10-26');
      assert.equal(w.since.toISOString(), '2026-10-26T00:00:00.000Z');
    }
  });
});

describe('shapeSocialStats', () => {
  test('no data → the contract empty shape', () => {
    assert.deepEqual(shapeSocialStats({ friends: 0, messagesThisWeek: 0, callsThisWeek: null, partner: null }), emptySocialStats());
    assert.deepEqual(shapeSocialStats(), emptySocialStats());
  });

  test('counts from the driver (strings, null sums) become non-negative integers', () => {
    const s = shapeSocialStats({ friends: '3', messagesThisWeek: 12, callsThisWeek: '2', partner: null });
    assert.deepEqual(s, { friends: 3, messagesThisWeek: 12, callsAndMeetingsThisWeek: 2, mostActivePartner: null });
  });

  test('mostActivePartner keeps only id, firstName and photo (AC2)', () => {
    const partner = { id: '31', firstName: 'Minji', profileImage: '/uploads/m.png', email: 'm@x', lastName: 'Kim', password: 'h' };
    assert.deepEqual(shapeSocialStats({ partner }).mostActivePartner, { id: 31, firstName: 'Minji', photo: '/uploads/m.png' });
    assert.equal(shapeSocialStats({ partner: { id: 1, firstName: null, profileImage: '' } }).mostActivePartner.photo, null);
  });

  test('emptySocialStats returns a new object each time', () => {
    assert.notEqual(emptySocialStats(), emptySocialStats());
  });
});
