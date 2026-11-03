// D6KELE-53 bug 1: the profile UI no longer creates Interest rows (POST /interests is admin-only),
// so every label it offers must be seeded by a migration. Adding a label to the UI without a
// migration that seeds it breaks saving that interest in production. Seed migrations (`NNseed-*Interests.cjs`) export
// PROFILE_INTEREST_LABELS (migration 28 is the first); this test unions them all.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const migrationsDir = new URL('../src/migrations/', import.meta.url);

/** Every label seeded by an interest seed migration (`NNseed-*Interests.cjs`). */
function readSeededLabels() {
  const labels = new Set();
  for (const file of readdirSync(migrationsDir).filter((f) => /^\d+seed-.*Interests\.cjs$/.test(f))) {
    const { PROFILE_INTEREST_LABELS } = require(fileURLToPath(new URL(file, migrationsDir)));
    for (const label of PROFILE_INTEREST_LABELS ?? []) labels.add(label);
  }
  return labels;
}

/** Read PROFILE_INTEREST_OPTIONS out of the frontend constants file (TypeScript, not importable here). */
function readUiLabels() {
  const src = readFileSync(
    new URL('../../Frontend/src/app/constants/profileInterests.ts', import.meta.url),
    'utf8'
  );
  const body = src.match(/PROFILE_INTEREST_OPTIONS\s*=\s*\[([\s\S]*?)\]/);
  assert.ok(body, 'PROFILE_INTEREST_OPTIONS not found in profileInterests.ts');
  return [...body[1].matchAll(/'([^']+)'|"([^"]+)"/g)].map((m) => m[1] ?? m[2]);
}

test('a migration seeds every interest label the profile UI offers', () => {
  const uiLabels = readUiLabels();
  assert.ok(uiLabels.length > 0);
  const seeded = readSeededLabels();
  const missing = uiLabels.filter((label) => !seeded.has(label));
  assert.deepEqual(missing, [], `Add a migration that seeds (and exports PROFILE_INTEREST_LABELS): ${missing.join(', ')}`);
});
