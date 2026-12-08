// The AI Tutor scenario catalog (task 026, step 3): src/data/tutorScenarios.cjs must match
// docs/research/tutor-scenarios.md section 3, which is what Dr. Kim reviews.
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { TUTOR_SCENARIOS } = require('../src/data/tutorScenarios.cjs');

const here = dirname(fileURLToPath(import.meta.url));
const doc = readFileSync(join(here, '../../../docs/research/tutor-scenarios.md'), 'utf8').replace(/\r\n/g, '\n');

const BASE_SLUGS = ['cafe-order', 'asking-directions', 'meeting-new-friend', 'weekend-plans', 'shopping', 'campus-small-talk', 'job-interview'];
const SECTIONS = ['ROLE:', 'SETTING:', "LEARNER'S GOAL:", 'WHAT TO COVER', 'OPENING LINE', 'STAYING IN ROLE:'];

describe('tutor scenario catalog', () => {
  it('has the 14 starter scenarios: 7 per target language, unique slugs', () => {
    assert.equal(TUTOR_SCENARIOS.length, 14);
    assert.equal(new Set(TUTOR_SCENARIOS.map((s) => s.slug)).size, 14);
    for (const [language, suffix] of [['Korean', 'ko'], ['English', 'en']]) {
      const slugs = TUTOR_SCENARIOS.filter((s) => s.targetLanguage === language).map((s) => s.slug).sort();
      assert.deepEqual(slugs, BASE_SLUGS.map((base) => `${base}-${suffix}`).sort());
    }
  });

  it('uses the difficulty values the games use', () => {
    for (const s of TUTOR_SCENARIOS) assert.ok(['Beginner', 'Intermediate', 'Advanced'].includes(s.difficulty), s.slug);
    assert.equal(TUTOR_SCENARIOS.find((s) => s.slug === 'job-interview-ko').difficulty, 'Advanced');
  });

  it('every row has both titles, both descriptions and a prompt with the six sections', () => {
    for (const s of TUTOR_SCENARIOS) {
      for (const field of ['title_en', 'title_ko', 'description_en', 'description_ko', 'systemPrompt']) {
        assert.ok(typeof s[field] === 'string' && s[field].trim().length > 0, `${s.slug}.${field}`);
      }
      assert.match(s.title_ko, /[가-힣]/, `${s.slug}.title_ko is Korean`);
      assert.match(s.description_ko, /[가-힣]/, `${s.slug}.description_ko is Korean`);
      for (const section of SECTIONS) assert.ok(s.systemPrompt.includes(section), `${s.slug} has ${section}`);
      assert.ok(!s.systemPrompt.includes('{{'), `${s.slug} has no unfilled placeholder`);
    }
  });

  it('matches tutor-scenarios.md section 3 word for word', () => {
    for (const s of TUTOR_SCENARIOS) {
      assert.ok(doc.includes(`#### \`${s.slug}\``), `${s.slug} heading`);
      assert.ok(doc.includes(`\`\`\`text\n${s.systemPrompt}\n\`\`\``), `${s.slug} systemPrompt`);
      assert.ok(doc.includes(`**description_en:** ${s.description_en}`), `${s.slug} description_en`);
      assert.ok(doc.includes(s.description_ko), `${s.slug} description_ko`);
      assert.ok(doc.includes(`| \`${s.slug}\` | ${s.targetLanguage} | ${s.difficulty} | ${s.title_en} | ${s.title_ko} |`), `${s.slug} table row`);
    }
  });
});

// Other test files use the real catalog at the same time (docs/development.md, "Writing tests"),
// and this migration rewrites and deletes all of it. So it runs against temporary copies of the
// two tables, which only this file's single connection can see.
describe('31seed-TutorScenario', { skip: !process.env.DB_HOST }, () => {
  let sequelize;
  let queryInterface;
  const migration = require('../src/migrations/31seed-TutorScenario.cjs');
  const slugs = TUTOR_SCENARIOS.map((s) => s.slug);

  const run = (sql, ...replacements) => sequelize.query(sql, { replacements });
  const select = async (sql, ...replacements) => (await run(sql, ...replacements))[0];
  const scenario = async (slug) => (await select('SELECT * FROM `TutorScenario` WHERE slug = ?', slug))[0];

  before(async () => {
    const { default: db } = await import('../src/models/index.js');
    const { database, username, password } = db.sequelize.config;
    await db.sequelize.close();
    // One connection that never idles out: temporary tables disappear with their connection.
    sequelize = new db.Sequelize(database, username, password, {
      ...db.sequelize.options,
      pool: { max: 1, min: 1, idle: 600000 },
    });
    for (const table of ['TutorScenario', 'TutorSession']) {
      await run(`CREATE TEMPORARY TABLE \`${table}Copy\` LIKE \`${table}\``);
      await run(`ALTER TABLE \`${table}Copy\` RENAME TO \`${table}\``);
    }
    queryInterface = sequelize.getQueryInterface();
  });

  after(async () => {
    await sequelize?.close().catch(() => {});
  });

  it('running it again keeps exactly one row per slug and refreshes the text', async () => {
    await migration.up(queryInterface);
    await run("UPDATE `TutorScenario` SET title_en = 'stale' WHERE slug = 'cafe-order-ko'");
    await migration.up(queryInterface);
    assert.equal((await select('SELECT id FROM `TutorScenario` WHERE slug IN (?)', slugs)).length, 14);
    const cafe = await scenario('cafe-order-ko');
    assert.equal(cafe.title_en, 'Ordering at a café');
    assert.equal(cafe.systemPrompt, TUTOR_SCENARIOS.find((s) => s.slug === 'cafe-order-ko').systemPrompt);
  });

  it('keeps a deactivated scenario off when it runs again', async () => {
    await run("UPDATE `TutorScenario` SET isActive = 0 WHERE slug = 'shopping-en'");
    await migration.up(queryInterface);
    assert.equal(Boolean((await scenario('shopping-en')).isActive), false);
  });

  it('down deletes unused rows and deactivates rows a session still uses', async () => {
    const used = await scenario('job-interview-en');
    // The copy has no foreign keys, so no user row is needed (tutorTables.db.test.js covers RESTRICT).
    await run(
      "INSERT INTO `TutorSession` (userId, scenarioId, targetLanguage, proficiencyLevel) VALUES (1, ?, 'English', 'Fluent')",
      used.id,
    );
    await migration.down(queryInterface);
    const left = await select('SELECT slug, isActive FROM `TutorScenario`');
    assert.deepEqual(left.map((r) => [r.slug, Boolean(r.isActive)]), [['job-interview-en', false]]);
  });
});
