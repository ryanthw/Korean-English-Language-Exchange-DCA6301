// Parses every backend source file with `node --check` (no execution, no DB needed).
// Usage: npm run check:syntax
import { execFileSync } from 'node:child_process';
import { readdirSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';

const roots = ['src', 'scripts', 'test', 'app.cjs'];
const exts = new Set(['.js', '.cjs', '.mjs']);
const skip = new Set(['node_modules', 'uploads', 'public']);

function collect(p, out) {
  const st = statSync(p, { throwIfNoEntry: false });
  if (!st) return out;
  if (st.isDirectory()) {
    for (const name of readdirSync(p)) if (!skip.has(name)) collect(join(p, name), out);
  } else if (exts.has(extname(p))) {
    out.push(p);
  }
  return out;
}

const files = roots.flatMap((r) => collect(r, []));
let failed = 0;
for (const f of files) {
  try {
    execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' });
  } catch (e) {
    failed++;
    console.error(`✗ ${f}\n${e.stderr?.toString() || e.message}`);
  }
}
console.log(`${files.length - failed}/${files.length} files parsed OK`);
process.exit(failed ? 1 : 0);
