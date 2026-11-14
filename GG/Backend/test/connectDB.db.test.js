// DB tests for the legacy mysql2 pool's time zone (task 039, D6KELE-70). The pool must use UTC
// like Sequelize: its session time_zone (for NOW()) and its DATETIME <-> Date conversion.
// Production's MySQL runs on EST, so the pool's NOW() stored EST wall clock, which Sequelize
// then read as UTC (5 h early). Runs only when DB_HOST is set.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';

// A non-UTC process zone, as in production, so a pool that reads dates in local time fails
// here whatever zone the machine running the tests is in. Set before anything is imported.
process.env.TZ = 'America/New_York';

const hasDb = Boolean(process.env.DB_HOST);

describe('legacy pool time zone (task 039)', { skip: !hasDb && 'DB_HOST not set' }, () => {
  let pool;
  let db;

  before(async () => {
    ({ pool } = await import('../src/config/connectDB.js'));
    ({ default: db } = await import('../src/models/index.js'));
  });

  after(async () => {
    await db?.sequelize.close().catch(() => {});
    await Promise.resolve(pool?.end?.()).catch(() => {});
  });

  test("every pool connection's session is UTC, whatever the server's zone", async () => {
    // More than one connection, so a setting that only reached the first would fail.
    const zones = await Promise.all(
      Array.from({ length: 3 }, () => pool.query('SELECT @@session.time_zone AS tz, SLEEP(0.05)').then(([[r]]) => r.tz))
    );
    assert.deepEqual(zones, ['+00:00', '+00:00', '+00:00']);
  });

  test("the pool's NOW() is the real time", async () => {
    const [[row]] = await pool.query('SELECT NOW() AS now');
    assert.ok(Math.abs(row.now.getTime() - Date.now()) < 5000, `pool NOW() was ${row.now.toISOString()}`);
  });

  test('the pool reads a DATETIME as UTC, as Sequelize does', async () => {
    const sql = "SELECT CAST('2026-11-04 05:26:04' AS DATETIME) AS d";
    const [[fromPool]] = await pool.query(sql);
    const [[fromSequelize]] = await db.sequelize.query(sql);
    assert.equal(fromPool.d.toISOString(), '2026-11-04T05:26:04.000Z');
    assert.equal(fromPool.d.getTime(), new Date(fromSequelize.d).getTime());
  });

  test('the pool writes a Date as UTC', async () => {
    const [[row]] = await pool.query("SELECT DATE_FORMAT(?, '%Y-%m-%d %H:%i:%s') AS s", [new Date('2026-11-04T05:26:04Z')]);
    assert.equal(row.s, '2026-11-04 05:26:04');
  });
});
