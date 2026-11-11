// DB tests for matchingService.findMatches (task 028, step 4): who is eligible, the batched
// interests and availability, filters, sorting and the fixed query count. Run only when
// DB_HOST is set. Every user created here has `stamp` in its first name, and the tests search
// by it, so other rows in the database never affect the results.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

const hasDb = Boolean(process.env.DB_HOST);

describe('matchingService.findMatches', { skip: !hasDb && 'DB_HOST not set' }, () => {
  let db;
  let pool;
  let findMatches;
  let languageFit;
  let languageFitGroups;
  let partnerMatching;
  let loadFacts;
  const stamp = `Mx${crypto.randomUUID().slice(0, 8)}`;
  const users = {};
  let interestIds = [];

  const createUser = async (label, profile = {}) => {
    const user = await db.UserAccount.create({
      email: `test+${crypto.randomUUID()}@example.com`,
      firstName: `${stamp}${label}`,
      lastName: 'Test',
    });
    const fields = {
      native_language: 'English',
      target_language: 'Korean',
      target_language_proficiency: 'Beginner',
      age: 25,
      gender: 'Other',
      profession: 'Student',
      default_time_zone: 'UTC',
      visibility: 'Show',
      commitment_level: 3,
      ...profile,
    };
    const cols = Object.keys(fields);
    await db.sequelize.query(
      `INSERT INTO UserProfile (id, ${cols.join(', ')}, createdAt, updatedAt) VALUES (?, ${cols.map(() => '?').join(', ')}, NOW(), NOW())`,
      { replacements: [user.id, ...cols.map((c) => fields[c])] }
    );
    users[label] = user;
    return user;
  };

  const request = (a, b, status, blockedUntilSql = 'NULL') =>
    db.sequelize.query(
      `INSERT INTO FriendRequest (requesterId, recipientId, pairUser1Id, pairUser2Id, status, blockedUntil, createdAt, updatedAt)
       VALUES (?, ?, ?, ?, ?, ${blockedUntilSql}, NOW(), NOW())`,
      { replacements: [a.id, b.id, Math.min(a.id, b.id), Math.max(a.id, b.id), status] }
    );

  /** findMatches for the viewer, restricted to this file's users. */
  const run = (options = {}) => findMatches(users.viewer.id, { ...options, filters: { search: stamp, ...options.filters } });
  const labels = (matches) => matches.map((m) => m.firstName.slice(stamp.length));

  before(async () => {
    process.env.SESSION_SECRET ??= 'test-only-session-secret';
    ({ default: db } = await import('../src/models/index.js'));
    ({ pool } = await import('../src/config/connectDB.js'));
    ({ findMatches, languageFit, languageFitGroups } = await import('../src/Service/matchingService.js'));
    ({ partnerMatching } = await import('../src/mcp/tools/partnerMatching.js'));
    ({ loadFacts } = await import('../src/Service/recommendationService.js'));

    const [rows] = await db.sequelize.query('SELECT id FROM Interest ORDER BY id LIMIT 3');
    interestIds = rows.map((r) => r.id);
    assert.equal(interestIds.length, 3, 'needs the seeded Interest rows (migration 28)');

    await createUser('viewer', {
      native_language: 'Korean', target_language: 'English', default_time_zone: 'Asia/Seoul',
      learning_goal: 'Travel preparation', preferred_partner_gender: 'Female',
      communication_style: 'Casual', mbti: 'INFJ', zodiac: 'Aries',
    });
    await createUser('show', { gender: 'Female', learning_goal: 'Travel preparation', default_time_zone: 'America/New_York', zodiac: 'Leo' });
    await createUser('nullvis', { visibility: null });
    await createUser('hidden', { visibility: 'Hide' });
    await createUser('friend');
    await createUser('pending');
    await createUser('rejected');
    await createUser('cooling');
    await createUser('cooled');
    await createUser('legacy');
    // No native language: nobody can exchange with them (task 042).
    await createUser('nonative', { native_language: null });
    await createUser('blanknative', { native_language: '  ' });
    await createUser('tabnative', { native_language: '\t\n' }); // MySQL TRIM() keeps these
    // Davis's review scenario (task 042): same languages as the viewer, sharing style, MBTI and
    // zodiac, outscore a swap with little else in common. Discover lists them; the assistant must not.
    for (const label of ['samelangA', 'samelangB']) {
      await createUser(label, {
        native_language: 'Korean', target_language: 'English', communication_style: 'Casual', mbti: 'INFJ', zodiac: 'Aries',
      });
    }
    await createUser('swapweak', { commitment_level: 1 });
    await createUser('oneway', { native_language: 'English', target_language: 'Japanese', zodiac: 'Taurus' });
    // Same languages as samelangA and shares goal, style, MBTI and zodiac with it, so samelangA is
    // its top Discover match; the dashboard must still name a language fit (task 042).
    await createUser('viewer2', {
      native_language: 'Korean', target_language: 'English', learning_goal: 'Business', communication_style: 'Casual',
      mbti: 'INFJ', zodiac: 'Aries',
    });
    await db.sequelize.query("UPDATE UserProfile SET learning_goal = 'Business' WHERE id IN (?)", {
      replacements: [[users.samelangA.id]],
    });

    await request(users.viewer, users.friend, 'accepted');
    await request(users.pending, users.viewer, 'pending');
    await request(users.viewer, users.rejected, 'rejected');
    await request(users.viewer, users.cooling, 'removed', 'DATE_ADD(NOW(), INTERVAL 1 HOUR)');
    await request(users.cooled, users.viewer, 'removed', 'DATE_SUB(NOW(), INTERVAL 1 HOUR)');
    // The dump's FriendsModel has no timestamps (schema.mysql.sql lists them), so insert only these columns.
    await db.sequelize.query(
      "INSERT INTO FriendsModel (user1_ID, user2_ID, status) VALUES (?, ?, 'accepted')",
      { replacements: [users.legacy.id, users.viewer.id] }
    );

    // Shared interests and availability between viewer and show: Seoul Mon 07:00–10:00 vs New York Sun 17:00–21:00 = 3 h.
    for (const [user, ids] of [[users.viewer, interestIds], [users.show, interestIds.slice(0, 2)]]) {
      for (const interestId of ids) {
        await db.sequelize.query('INSERT INTO UserInterest (user_id, interest_id, createdAt, updatedAt) VALUES (?, ?, NOW(), NOW())', {
          replacements: [user.id, interestId],
        });
      }
    }
    await db.UserAvailability.create({ user_id: users.viewer.id, day_of_week: 'Monday', start_time: '07:00:00', end_time: '10:00:00' });
    await db.UserAvailability.create({ user_id: users.show.id, day_of_week: 'Sunday', start_time: '17:00:00', end_time: '21:00:00' });
  });

  after(async () => {
    if (!db) return;
    const ids = Object.values(users).map((u) => u.id);
    if (ids.length) {
      await db.sequelize.query('DELETE FROM FriendRequest WHERE requesterId IN (?) OR recipientId IN (?)', { replacements: [ids, ids] });
      await db.sequelize.query('DELETE FROM FriendsModel WHERE user1_ID IN (?) OR user2_ID IN (?)', { replacements: [ids, ids] });
      await db.sequelize.query('DELETE FROM UserProfile WHERE id IN (?)', { replacements: [ids] }); // cascades to UserInterest, UserAvailability
      await db.UserAccount.destroy({ where: { id: ids } });
    }
    await db.sequelize.close().catch(() => {});
    await Promise.resolve(pool?.end?.()).catch(() => {});
  });

  test('only eligible candidates: hidden, self, friends, pending, legacy friends and cooling pairs are left out', async () => {
    const { viewer, matches } = await run({ sort: 'name' });
    assert.equal(viewer.id, users.viewer.id);
    assert.deepEqual(labels(matches), ['cooled', 'nullvis', 'oneway', 'rejected', 'samelangA', 'samelangB', 'show', 'swapweak', 'viewer2']);
  });

  test('profiles without a native language are never candidates, so every match has a reason (task 042)', async () => {
    const ids = (await run()).matches.map((m) => m.id);
    assert.equal(ids.includes(users.nonative.id), false);
    assert.equal(ids.includes(users.blanknative.id), false);
    assert.equal(ids.includes(users.tabnative.id), false);
  });

  test('no email in the rows, and search doesn\'t match on email (task 042)', async () => {
    const { matches } = await run();
    for (const m of matches) assert.equal('email' in m, false, m.firstName);
    const byEmail = await findMatches(users.viewer.id, { filters: { search: users.show.email } });
    assert.equal(byEmail.matches.some((m) => m.id === users.show.id), false);
    const byName = await findMatches(users.viewer.id, { filters: { search: users.show.firstName } });
    assert.deepEqual(byName.matches.map((m) => m.id), [users.show.id]);
  });

  test('every match has a 0–100 score and at least one reason; private fields are not returned', async () => {
    const { matches } = await run();
    for (const m of matches) {
      assert.ok(Number.isInteger(m.score) && m.score >= 0 && m.score <= 100, `${m.firstName}: ${m.score}`);
      assert.ok(m.reasons.length > 0, m.firstName);
      assert.equal('preferred_partner_gender' in m, false);
      assert.equal('availability' in m, false);
      assert.equal('interestIds' in m, false);
    }
  });

  test('interests, availability, goal and gender preference come from the batched rows', async () => {
    const { matches } = await run();
    assert.equal(labels(matches)[0], 'show', 'the best match ranks first');
    const show = matches[0];
    const keys = show.reasons.map((r) => r.key);
    assert.equal(keys[0], 'languageSwap');
    assert.ok(keys.includes('learningGoal'));
    assert.ok(keys.includes('genderPreference'));
    assert.deepEqual(show.reasons.find((r) => r.key === 'sharedInterests'), { key: 'sharedInterests', params: { count: 2 } });
    assert.deepEqual(show.reasons.find((r) => r.key === 'availabilityOverlap'), { key: 'availabilityOverlap', params: { hours: 3 } });
    // swap 50 + goal 40 + commitment 25 + interests 10 + availability 15 + gender 10 = 150 of 245.
    assert.equal(show.score, Math.round((100 * 150) / 245));
    assert.equal(show.interestNames.split('||').length, 2, 'Discover columns are still there');
  });

  test('filters and sorting still work', async () => {
    const { matches } = await run({ filters: { learningGoal: 'Travel preparation' } });
    assert.deepEqual(labels(matches), ['show']);
    const byName = await run({ sort: 'name' });
    assert.deepEqual(labels(byName.matches), [...labels(byName.matches)].sort());
    const page = await run({ sort: 'name', offset: 1, limit: 2 });
    assert.deepEqual(labels(page.matches), labels(byName.matches).slice(1, 3));
  });

  test('a fixed number of queries, whatever the candidate count (no N+1)', async (t) => {
    let calls = 0;
    const count = (name) => {
      const original = pool[name].bind(pool);
      t.mock.method(pool, name, (...args) => {
        calls += 1;
        return original(...args);
      });
    };
    count('execute');
    count('query');
    await run({ filters: { search: `${stamp}show` } });
    const one = calls;
    calls = 0;
    const { matches } = await run();
    assert.ok(matches.length >= 4);
    assert.equal(calls, one);
    assert.equal(one, 4, 'viewer, candidates, interests, availability');
  });

  test('a viewer without a profile gets no matches', async () => {
    assert.deepEqual(await findMatches(999999999), { viewer: null, matches: [] });
  });

  test('the assistant tool gives the same score and reasons as Discover, from the same candidates (AC1)', async () => {
    const result = await partnerMatching({ userId: users.viewer.id, criteria: { zodiac: 'leo' } });
    assert.equal(result.success, true);
    const { viewer: viewerRow, matches: all } = await findMatches(users.viewer.id);
    const byId = new Map(all.map((m) => [m.id, m]));
    const fits = all.filter((m) => languageFit(viewerRow, m) !== null);
    assert.ok(result.matches.length > 0 && result.matches.length <= 10);
    assert.equal(result.totalMatches, fits.length);
    for (const m of result.matches) {
      assert.ok(byId.has(m.userId), `${m.userId} is an eligible candidate`);
      assert.equal(m.compatibilityScore, byId.get(m.userId).score);
      assert.notEqual(languageFit(viewerRow, byId.get(m.userId)), null, `${m.userId} has a language fit`);
      assert.deepEqual(m.reasons, byId.get(m.userId).reasons);
    }
    // The criterion puts the Leo first without changing scores; hidden profiles and friends never appear.
    assert.equal(result.matches[0].userId, users.show.id);
    assert.equal(result.matches[0].sharedInterests.length, 2);
    const ids = result.matches.map((m) => m.userId);
    for (const label of ['hidden', 'friend', 'pending', 'cooling', 'legacy', 'viewer']) {
      assert.equal(ids.includes(users[label].id), false, label);
    }
  });

  test('the assistant only suggests language fits, swaps first, even when others outscore them (task 042)', async () => {
    const { matches } = await run();
    const score = (label) => matches.find((m) => m.id === users[label].id).score;
    // The review's scenario holds on Discover: same-language candidates outscore a weak swap.
    assert.ok(score('samelangA') > score('swapweak'), `${score('samelangA')} > ${score('swapweak')}`);

    // This file's users, grouped the way the assistant and the dashboard group them.
    const { viewer } = await findMatches(users.viewer.id);
    const [swaps, oneWay] = languageFitGroups(viewer, matches);
    const name = (m) => m.firstName.slice(stamp.length);
    assert.ok(swaps.map(name).includes('swapweak'));
    assert.deepEqual(oneWay.map(name), ['oneway']);
    for (const label of ['samelangA', 'samelangB', 'viewer2']) {
      assert.equal([...swaps, ...oneWay].some((m) => m.id === users[label].id), false, label);
    }

    // Other rows in the DB can fill the 10 places, so check what is returned and its order.
    const result = await partnerMatching({ userId: users.viewer.id });
    const byId = new Map(matches.map((m) => [m.id, m]));
    const fitOf = (m) => languageFit(viewer, { native_language: m.nativeLanguage, target_language: m.targetLanguage });
    for (const m of result.matches) assert.notEqual(fitOf(m), null, m.firstName);
    for (const label of ['samelangA', 'samelangB', 'viewer2']) {
      assert.equal(result.matches.some((m) => m.userId === users[label].id), false, label);
    }
    const firstOneWay = result.matches.findIndex((m) => fitOf(m) === 'oneWay');
    if (firstOneWay >= 0) {
      assert.equal(result.matches.slice(firstOneWay).some((m) => fitOf(m) === 'swap'), false, 'swaps before one-way fits');
    }
    for (const m of result.matches.filter((x) => byId.has(x.userId))) assert.equal(m.compatibilityScore, byId.get(m.userId).score);
  });

  test('assistant criteria rank first across both language groups (plan 028 D6, task 042)', async () => {
    // Only oneway (a one-way fit) is a Taurus among this file's users; it must lead even though swaps outrank it.
    const result = await partnerMatching({ userId: users.viewer.id, criteria: { zodiac: 'taurus' } });
    const taurus = result.matches.filter((m) => String(m.zodiac).toLowerCase() === 'taurus');
    assert.ok(taurus.some((m) => m.userId === users.oneway.id), 'oneway is listed');
    assert.deepEqual(result.matches.slice(0, taurus.length), taurus, 'every Taurus comes before the rest');
  });

  test('the assistant tool still reports a missing profile', async () => {
    assert.equal((await partnerMatching({ userId: 999999999 })).error, 'User profile not found');
    assert.equal((await partnerMatching({})).error, 'userId is required');
  });

  test('the dashboard\'s find-partner card names the same top match Discover ranks first (AC1)', async () => {
    const { matches } = await findMatches(users.viewer.id);
    const facts = await loadFacts(users.viewer.id, { social: { friends: 0 } });
    assert.equal(facts.topMatchName, matches[0].firstName, 'the top match is a swap here, so it is the same as Discover');
    const withFriends = await loadFacts(users.viewer.id, { social: { friends: 2 } });
    assert.equal(withFriends.topMatchName, null, 'not looked up when the user has friends');
  });

  test('the find-partner card never names a partner without a language fit (task 042)', async () => {
    const { viewer, matches } = await findMatches(users.viewer2.id);
    assert.equal(matches[0].id, users.samelangA.id, 'precondition: a same-language user tops Discover');
    const [swaps, oneWay] = languageFitGroups(viewer, matches);
    const facts = await loadFacts(users.viewer2.id, { social: { friends: 0 } });
    assert.equal(facts.topMatchName, (swaps[0] ?? oneWay[0]).firstName);
    assert.notEqual(facts.topMatchName, users.samelangA.firstName);
  });

  test('a failing match lookup leaves the card without a name instead of failing the dashboard', async (t) => {
    t.mock.method(pool, 'execute', async () => { throw new Error('boom'); });
    t.mock.method(console, 'warn', () => {});
    const facts = await loadFacts(users.viewer.id, { social: { friends: 0 } });
    assert.equal(facts.topMatchName, null);
    assert.equal(facts.friendsCount, 0);
  });
});
