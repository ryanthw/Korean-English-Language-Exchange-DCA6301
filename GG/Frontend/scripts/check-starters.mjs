#!/usr/bin/env node
// Validates the conversation starter bank, src/app/constants/conversationStarters.json (task 068).
// Run: npm run check:starters            (or: node scripts/check-starters.mjs <path-to-json>)
// Errors (exit 1): duplicate ids, an empty language, more than 120 characters, an unknown
// category id, a missing emoji, duplicate text. Warnings (exit 0): English that starts like a
// yes/no question, a rule a script can only guess at, so a person checks it.
// Prints a Markdown summary table (paste it into the PR).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const BANK_PATH = process.argv[2] ?? fileURLToPath(new URL('../src/app/constants/conversationStarters.json', import.meta.url));
const MAX_CHARS = 120;
// Adding a category is a deliberate change: add its id here too.
const KNOWN_CATEGORIES = [
  'icebreakers', 'hobbies', 'food', 'culture', 'practice',
  'travel', 'daily-life', 'entertainment', 'school-work', 'would-you-rather',
];
const EMOJI = /\p{Extended_Pictographic}/u;
const YES_NO_START = /^(do|does|did|have|has|had|can|could|are|is|was|were|will|should|shall|want|would(?! you rather))\b/i;

const errors = [];
const warnings = [];
const isText = (v) => typeof v === 'string' && v.trim().length > 0;
// Characters as people count them (code points), not UTF-16 units.
const length = (s) => [...s].length;
const normalize = (s) => s.normalize('NFC').toLowerCase().replace(/[\s\p{P}]+/gu, ' ').trim();

let bank;
try {
  bank = JSON.parse(readFileSync(BANK_PATH, 'utf8'));
} catch (err) {
  console.error(`Can't read ${BANK_PATH}: ${err.message}`);
  process.exit(1);
}

const categories = Array.isArray(bank?.categories) ? bank.categories : [];
if (categories.length === 0) errors.push('No "categories" array.');

const ids = new Map(); // id → where
const texts = { english: new Map(), korean: new Map() };
const rows = [];

categories.forEach((cat, ci) => {
  const where = `category ${cat?.id ?? `#${ci}`}`;
  if (!KNOWN_CATEGORIES.includes(cat?.id)) errors.push(`${where}: unknown category id (known: ${KNOWN_CATEGORIES.join(', ')}).`);
  for (const key of ['labelEn', 'labelKo']) if (!isText(cat?.[key])) errors.push(`${where}: empty ${key}.`);
  if (!isText(cat?.emoji) || !EMOJI.test(cat.emoji)) errors.push(`${where}: missing emoji.`);
  if (ids.has(cat?.id)) errors.push(`${where}: duplicate category id.`);
  ids.set(cat?.id, where);

  const prompts = Array.isArray(cat?.prompts) ? cat.prompts : [];
  if (prompts.length === 0) errors.push(`${where}: no prompts.`);
  prompts.forEach((p, pi) => {
    const at = `${cat?.id}/${p?.id ?? `#${pi}`}`;
    if (!isText(p?.id)) errors.push(`${at}: missing id.`);
    else if (ids.has(p.id)) errors.push(`${at}: duplicate id (also ${ids.get(p.id)}).`);
    else ids.set(p.id, at);
    if (!isText(p?.emoji) || !EMOJI.test(p.emoji)) errors.push(`${at}: missing emoji.`);
    for (const lang of ['english', 'korean']) {
      const text = p?.[lang];
      if (!isText(text)) {
        errors.push(`${at}: empty ${lang}.`);
        continue;
      }
      if (length(text) > MAX_CHARS) errors.push(`${at}: ${lang} is ${length(text)} characters (max ${MAX_CHARS}).`);
      const key = normalize(text);
      if (texts[lang].has(key)) errors.push(`${at}: same ${lang} text as ${texts[lang].get(key)}.`);
      else texts[lang].set(key, at);
    }
    if (isText(p?.english) && YES_NO_START.test(p.english.trim())) {
      warnings.push(`${at}: may be a yes/no question: "${p.english}"`);
    }
  });
  rows.push([cat?.id, cat?.labelEn, cat?.labelKo, prompts.length]);
});

const total = rows.reduce((n, r) => n + r[3], 0);
console.log('| Category | English | Korean | Starters |');
console.log('|---|---|---|---|');
for (const r of rows) console.log(`| ${r.join(' | ')} |`);
console.log(`| **Total** | | | **${total}** |`);
console.log('');
for (const w of warnings) console.log(`⚠️  ${w}`);
for (const e of errors) console.log(`❌ ${e}`);
console.log(
  `\n${errors.length === 0 ? 'All checks pass' : `${errors.length} error(s)`}` +
    `, ${warnings.length} warning(s): ${total} starters in ${rows.length} categories.`,
);
process.exit(errors.length === 0 ? 0 : 1);
