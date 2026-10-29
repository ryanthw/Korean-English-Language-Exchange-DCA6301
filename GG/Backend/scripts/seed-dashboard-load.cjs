#!/usr/bin/env node
/**
 * Dev-only load data for the Home Dashboard ≤ 2 s check (task 009, D6KELE-19, IP US1 AC7).
 *
 *   node scripts/seed-dashboard-load.cjs                 seed (1,000 users, 50 completed games each)
 *   node scripts/seed-dashboard-load.cjs --measure       time GET /api/dashboard/summary as seeded users
 *   node scripts/seed-dashboard-load.cjs --clean         delete every seeded user and their rows
 *
 * Options: --users N, --games-per-user N, --base http://localhost:8080 (for --measure),
 * --allow-host (seed or clean a DB_HOST that isn't localhost, e.g. a Docker service name).
 *
 * Synthetic data only. Every seeded user's email ends in @dashboard-load.test, which is how
 * --clean finds them (plan D5). They share one password (SEED_PASSWORD below) so you can log
 * in as any of them. Refuses to run when NODE_ENV=production. Dates are written in UTC, like
 * Sequelize's own writes (the connection uses timezone 'Z').
 */
'use strict';

const path = require('path');
const crypto = require('crypto');
const dotenv = require('dotenv');
const mysql = require('mysql2/promise');
const bcrypt = require('bcryptjs');

dotenv.config({ path: path.join(__dirname, '..', '.env'), override: false });

const DOMAIN = 'dashboard-load.test';
const SEED_PASSWORD = 'LoadTest-12345';
const DAY_MS = 24 * 60 * 60 * 1000;
const GAME_TYPES = ['term-matching', 'grammar-quiz', 'pronunciation-drill'];
const ZONES = ['America/New_York', 'Asia/Seoul', 'UTC', 'Europe/London'];
const LEVELS = ['Beginner', 'Elementary', 'Intermediate', 'Proficient', 'Fluent'];
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const FRIENDS_PER_USER = 3;
const MESSAGES_PER_CHAT = 5;
const BATCH = 1000;

function parseArgs(argv) {
  const args = { users: 1000, gamesPerUser: 50, base: 'http://localhost:8080', mode: 'seed', allowHost: false };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--clean') args.mode = 'clean';
    else if (a === '--measure') args.mode = 'measure';
    else if (a === '--allow-host') args.allowHost = true;
    else if (a === '--users') args.users = Number(argv[++i]);
    else if (a === '--games-per-user') args.gamesPerUser = Number(argv[++i]);
    else if (a === '--base') args.base = String(argv[++i]).replace(/\/$/, '');
    else throw new Error(`Unknown option ${a}`);
  }
  if (!Number.isInteger(args.users) || args.users < 2) throw new Error('--users must be an integer ≥ 2');
  if (!Number.isInteger(args.gamesPerUser) || args.gamesPerUser < 0) throw new Error('--games-per-user must be an integer ≥ 0');
  return args;
}

const pick = (list, i) => list[i % list.length];
const daysAgo = (now, days, hour = 12) => {
  const d = new Date(now.getTime() - days * DAY_MS);
  d.setUTCHours(hour, (days * 7) % 60, 0, 0);
  return d;
};

/** Multi-row INSERT in batches; `columns` and the table are fixed strings in this file. */
async function insertRows(conn, table, columns, rows, suffix = '') {
  for (let i = 0; i < rows.length; i += BATCH) {
    const chunk = rows.slice(i, i + BATCH);
    const placeholders = chunk.map(() => `(${columns.map(() => '?').join(', ')})`).join(', ');
    await conn.query(`INSERT INTO ${table} (${columns.join(', ')}) VALUES ${placeholders} ${suffix}`, chunk.flat());
  }
}

async function seededIds(conn) {
  const [rows] = await conn.query('SELECT id FROM useraccount WHERE email LIKE ? ORDER BY id', [`%@${DOMAIN}`]);
  return rows.map((r) => r.id);
}

async function columnsOf(conn, table) {
  const [rows] = await conn.query(
    'SELECT column_name AS name FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = ?', [table]);
  return new Set(rows.map((r) => r.name ?? r.NAME ?? r.COLUMN_NAME));
}

async function tableExists(conn, table) {
  const [rows] = await conn.query('SELECT 1 FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = ?', [table]);
  return rows.length > 0;
}

async function seed(conn, { users, gamesPerUser }) {
  if ((await seededIds(conn)).length) throw new Error(`Seeded users already exist. Run with --clean first.`);
  const now = new Date();
  const hash = bcrypt.hashSync(SEED_PASSWORD, 10);
  const t0 = Date.now();

  // Users: varied level/XP; gameStats.games_played matches the GameSession rows below.
  await insertRows(conn, 'useraccount',
    ['email', 'password', 'firstName', 'lastName', 'xp', 'level', 'gameStats', 'createdAt', 'updatedAt'],
    Array.from({ length: users }, (_, i) => [
      `seed-${i}@${DOMAIN}`, hash, `Seed${i}`, 'Load', (i * 37) % 400, 1 + (i % 10),
      JSON.stringify({ games_played: gamesPerUser, term_matching_played: Math.ceil(gamesPerUser / 3) }), now, now,
    ]));
  const ids = await seededIds(conn);

  await insertRows(conn, 'UserProfile',
    ['id', 'native_language', 'target_language', 'target_language_proficiency', 'age', 'gender', 'profession', 'default_time_zone', 'createdAt', 'updatedAt'],
    ids.map((id, i) => [id, i % 2 ? 'Korean' : 'English', i % 2 ? 'English' : 'Korean', pick(LEVELS, i), 20 + (i % 30), 'Other', 'Student', pick(ZONES, i), now, now]));

  // Completed games over the last 120 days; pronunciation drills carry a 40–100 score.
  const games = [];
  const daily = new Map();
  ids.forEach((id, u) => {
    for (let g = 0; g < gamesPerUser; g += 1) {
      const gameType = pick(GAME_TYPES, u + g);
      const ago = (u * 7 + g * 13) % 120;
      const at = daysAgo(now, ago, 8 + (g % 12));
      const score = 40 + ((u * 11 + g * 17) % 61);
      const xp = 10 + (g % 30);
      games.push([id, gameType, 'Beginner', score, gameType === 'pronunciation-drill' ? null : Math.round(score / 10), 10, xp, 'completed', at, at, at]);
      const key = `${id}|${at.toISOString().slice(0, 10)}`;
      const day = daily.get(key) ?? { id, date: at.toISOString().slice(0, 10), xp: 0, games: 0 };
      day.xp += xp;
      day.games += 1;
      daily.set(key, day);
    }
  });
  await insertRows(conn, 'GameSession',
    ['userId', 'gameType', 'difficulty', 'score', 'correct', 'total', 'xpEarned', 'status', 'completedAt', 'createdAt', 'updatedAt'], games);
  await insertRows(conn, 'UserDailyActivity',
    ['userId', 'activityDate', 'xpEarned', 'gamesCompleted', 'chatMessages', 'createdAt', 'updatedAt'],
    [...daily.values()].map((d) => [d.id, d.date, d.xp, d.games, 2, now, now]),
    'ON DUPLICATE KEY UPDATE xpEarned = VALUES(xpEarned), gamesCompleted = VALUES(gamesCompleted)');

  // Friends: each user with the next FRIENDS_PER_USER users (a ring), accepted, in both
  // FriendRequest (dashboard source of truth) and FriendsModel (v5 pages).
  const pairs = [];
  ids.forEach((id, i) => {
    for (let k = 1; k <= FRIENDS_PER_USER; k += 1) pairs.push([id, ids[(i + k) % ids.length]]);
  });
  const sorted = (a, b) => [Math.min(a, b), Math.max(a, b)];
  await insertRows(conn, 'FriendRequest',
    ['requesterId', 'recipientId', 'pairUser1Id', 'pairUser2Id', 'status', 'respondedAt', 'lastActionBy', 'createdAt', 'updatedAt'],
    pairs.map(([a, b]) => [a, b, ...sorted(a, b), 'accepted', now, b, now, now]),
    'ON DUPLICATE KEY UPDATE status = status');
  // Bootstrapped DBs (database-import-all-in-one.sql) have FriendsModel without id/createdAt/updatedAt,
  // unlike schema.mysql.sql, so the timestamps are written only where the columns exist.
  const friendsTimes = (await columnsOf(conn, 'FriendsModel')).has('createdAt');
  await insertRows(conn, 'FriendsModel', ['user1_ID', 'user2_ID', 'status', ...(friendsTimes ? ['createdAt', 'updatedAt'] : [])],
    pairs.map(([a, b]) => [...sorted(a, b), 'accepted', ...(friendsTimes ? [now, now] : [])]), 'ON DUPLICATE KEY UPDATE status = status');
  // A pending request to the user 5 places on, so pending counts and items are exercised.
  await insertRows(conn, 'FriendRequest',
    ['requesterId', 'recipientId', 'pairUser1Id', 'pairUser2Id', 'status', 'lastActionBy', 'createdAt', 'updatedAt'],
    ids.map((id, i) => { const to = ids[(i + 5) % ids.length]; return [id, to, ...sorted(id, to), 'pending', id, now, now]; }),
    'ON DUPLICATE KEY UPDATE status = status');

  // One chat per friendship with a few recent messages.
  await insertRows(conn, 'ChatModel', ['senderId', 'receiverId', 'createdAt', 'updatedAt'],
    pairs.map(([a, b]) => [String(a), String(b), now, now]));
  const [chats] = await conn.query(
    'SELECT id, senderId, receiverId FROM ChatModel WHERE senderId IN (?) ORDER BY id', [ids.map(String)]);
  const messages = [];
  chats.forEach((c, n) => {
    for (let m = 0; m < MESSAGES_PER_CHAT; m += 1) {
      const at = daysAgo(now, (n + m) % 10, 9 + m);
      messages.push([c.id, Number(m % 2 ? c.receiverId : c.senderId), `Seed message ${m}`, at, at]);
    }
  });
  await insertRows(conn, 'MessageModel', ['chatId', 'senderId', 'text', 'createdAt', 'updatedAt'], messages);

  // One weekly meeting with the first friend.
  await insertRows(conn, 'MeetingModel', ['user1_id', 'user2_id', 'day_of_week', 'start_time', 'end_time', 'created_at', 'updated_at'],
    ids.map((id, i) => [id, ids[(i + 1) % ids.length], pick(DAYS, i), `${String(9 + (i % 10)).padStart(2, '0')}:00:00`, `${String(10 + (i % 10)).padStart(2, '0')}:00:00`, now, now]),
    'ON DUPLICATE KEY UPDATE day_of_week = day_of_week');

  // Live sessions for 30 % of users (10 % touched in the last minute → "online" for rule 3).
  // These rows hold no usable login: a cookie also needs the server's SESSION_SECRET signature.
  const sessions = ids.filter((_, i) => i % 10 < 3).map((id, i) => {
    const touched = i % 3 === 0 ? new Date(now.getTime() - 30 * 1000) : daysAgo(now, 1);
    return [crypto.randomUUID(), id, new Date(now.getTime() + 7 * DAY_MS), JSON.stringify({ cookie: {}, userId: id }), touched, touched];
  });
  await insertRows(conn, 'Session', ['sid', 'userId', 'expires', 'data', 'createdAt', 'updatedAt'], sessions);

  // Quest progress on every active individual quest for half the users.
  const [quests] = await conn.query("SELECT id, goal FROM Quest WHERE isActive = 1 AND type = 'individual'");
  const progress = [];
  ids.forEach((id, i) => {
    if (i % 2) return;
    for (const q of quests) progress.push([id, q.id, Math.min(q.goal - 1, i % Math.max(q.goal, 1)), 0, now, now, now]);
  });
  await insertRows(conn, 'UserQuestProgress', ['userId', 'questId', 'progress', 'completed', 'lastResetAt', 'createdAt', 'updatedAt'], progress);

  console.log(`Seeded ${ids.length} users, ${games.length} games, ${daily.size} activity days, ${pairs.length} friendships, `
    + `${messages.length} messages, ${ids.length} meetings, ${sessions.length} sessions, ${progress.length} quest rows `
    + `in ${((Date.now() - t0) / 1000).toFixed(1)} s.`);
  console.log(`Log in as seed-<n>@${DOMAIN} (n = 0..${ids.length - 1}) with password ${SEED_PASSWORD}.`);
}

async function clean(conn) {
  const ids = await seededIds(conn);
  if (!ids.length) {
    console.log('No seeded users found.');
    return;
  }
  const strIds = ids.map(String);
  const [chats] = await conn.query('SELECT id FROM ChatModel WHERE senderId IN (?) OR receiverId IN (?)', [strIds, strIds]);
  if (chats.length) await conn.query('DELETE FROM MessageModel WHERE chatId IN (?)', [chats.map((c) => c.id)]);
  await conn.query('DELETE FROM ChatModel WHERE senderId IN (?) OR receiverId IN (?)', [strIds, strIds]);
  await conn.query('DELETE FROM MeetingModel WHERE user1_id IN (?) OR user2_id IN (?)', [ids, ids]);
  await conn.query('DELETE FROM FriendsModel WHERE user1_ID IN (?) OR user2_ID IN (?)', [ids, ids]);
  await conn.query('DELETE FROM FriendRequest WHERE requesterId IN (?) OR recipientId IN (?)', [ids, ids]);
  for (const table of ['Session', 'UserQuestProgress', 'UserDailyActivity', 'GameSession', 'UserBadge', 'RecommendationDismissal']) {
    if (await tableExists(conn, table)) await conn.query(`DELETE FROM ${table} WHERE userId IN (?)`, [ids]);
  }
  await conn.query('DELETE FROM UserProfile WHERE id IN (?)', [ids]);
  await conn.query('DELETE FROM useraccount WHERE id IN (?)', [ids]);
  console.log(`Deleted ${ids.length} seeded users and their rows.`);
}

/** Logs in as a few seeded users and times GET /api/dashboard/summary (server must be running). */
async function measure(conn, { base }) {
  const ids = await seededIds(conn);
  if (!ids.length) throw new Error('No seeded users. Seed first.');
  const [rows] = await conn.query('SELECT email FROM useraccount WHERE id IN (?)', [[ids[0], ids[Math.floor(ids.length / 2)], ids[ids.length - 1]]]);
  const timings = [];
  for (const { email } of rows) {
    const login = await fetch(`${base}/api/login`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: SEED_PASSWORD }),
    });
    const cookie = (login.headers.get('set-cookie') || '').split(';')[0];
    if (!login.ok || !cookie) throw new Error(`Login failed for ${email}: ${login.status}`);
    for (const range of ['30d', '7d', 'all']) {
      for (let n = 0; n < 10; n += 1) {
        const t = process.hrtime.bigint();
        const res = await fetch(`${base}/api/dashboard/summary?range=${range}`, { headers: { Cookie: cookie } });
        await res.json();
        const ms = Number(process.hrtime.bigint() - t) / 1e6;
        if (res.status !== 200) throw new Error(`GET /summary → ${res.status}`);
        timings.push({ email, range, ms, first: n === 0 });
      }
    }
  }
  const ms = timings.map((x) => x.ms).sort((a, b) => a - b);
  const pct = (p) => ms[Math.min(ms.length - 1, Math.floor((p / 100) * ms.length))].toFixed(0);
  console.log(`${timings.length} requests for ${rows.length} users × 3 ranges: p50 ${pct(50)} ms, p95 ${pct(95)} ms, `
    + `max ${ms.at(-1).toFixed(0)} ms (first request per user/range: max ${Math.max(...timings.filter((x) => x.first).map((x) => x.ms)).toFixed(0)} ms). Budget: 2000 ms.`);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (process.env.NODE_ENV === 'production') throw new Error('Refusing to run with NODE_ENV=production.');
  const host = process.env.DB_HOST || '127.0.0.1';
  const database = process.env.DB_NAME || 'languageexchangematchmaker';
  if (!['localhost', '127.0.0.1', '::1'].includes(host) && !args.allowHost && args.mode !== 'measure') {
    throw new Error(`DB_HOST is ${host}, not localhost. Pass --allow-host if this really is a dev database.`);
  }
  console.log(`${args.mode} → ${host}/${database}`);
  const conn = await mysql.createConnection({
    host, port: Number(process.env.DB_PORT) || 3306, user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '', database, timezone: 'Z', multipleStatements: false,
  });
  try {
    if (args.mode === 'clean') await clean(conn);
    else if (args.mode === 'measure') await measure(conn, args);
    else await seed(conn, args);
  } finally {
    await conn.end();
  }
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
