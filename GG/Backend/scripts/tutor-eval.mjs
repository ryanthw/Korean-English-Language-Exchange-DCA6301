// Dev-only: measures Gemini latency, JSON validity and correction quality for the AI Tutor
// (D6KELE-27, docs/tasks/022-tutor-eval-plan.md). Not production code; the real gateway is a Sprint 2 ticket.
// Usage: npm run tutor-eval -- [--model <id>] [--lang ko|en] [--limit N] [--out <dir>] [--temperature 0.7] [--dry-run]
// Needs GEMINI_API_KEY in GG/Backend/.env or the environment (not for --dry-run). The key is never printed.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';
import dotenv from 'dotenv';
import {
  loadPromptSet, validatePromptSet, parsePromptSections, buildSystemPrompt, buildRequestBody,
  checkReply, summarize, redact, toGradingCsv, findPersonalData,
} from './lib/tutorEval.mjs';

const here = dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: resolve(here, '..', '.env') });

const EVAL_DIR = resolve(here, '..', '..', '..', 'docs', 'research', 'tutor-eval');
const DEFAULT_MODEL = 'gemini-3.5-flash-lite';
const MIN_GAP_MS = 4200; // free tier: 15 requests per minute
const TIMEOUT_MS = 10000; // ai-tutor.md gateway contract
const MAX_CONSECUTIVE_FAILURES = 3;

function parseArgs(argv) {
  const opts = { model: process.env.GEMINI_MODEL || DEFAULT_MODEL, lang: null, limit: null, out: EVAL_DIR, temperature: 0.7, dryRun: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dry-run') opts.dryRun = true;
    else if (a === '--model') opts.model = argv[++i];
    else if (a === '--lang') opts.lang = { ko: 'Korean', en: 'English' }[argv[++i]];
    else if (a === '--limit') opts.limit = Number(argv[++i]);
    else if (a === '--out') opts.out = resolve(argv[++i]);
    else if (a === '--temperature') opts.temperature = Number(argv[++i]);
    else throw new Error(`Unknown option: ${a}`);
  }
  if (opts.lang === undefined) throw new Error('--lang must be ko or en');
  if (opts.limit !== null && !(opts.limit > 0)) throw new Error('--limit must be a positive number');
  if (!/^[\w.-]+$/.test(opts.model)) throw new Error('--model has unexpected characters');
  return opts;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function callGemini(model, key, body) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  const t0 = performance.now();
  try {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    const text = await res.text();
    const latencyMs = Math.round(performance.now() - t0);
    return { status: res.status, latencyMs, text };
  } catch (e) {
    return { status: e.name === 'AbortError' ? 'timeout' : 'network', latencyMs: Math.round(performance.now() - t0), text: e.name === 'AbortError' ? '' : e.message };
  } finally {
    clearTimeout(timer);
  }
}

function retryDelayMs(text) {
  const m = /"retryDelay":\s*"(\d+(?:\.\d+)?)s"/.exec(text);
  return Math.min(60000, m ? Math.ceil(Number(m[1]) * 1000) + 500 : 15000);
}

function readModelText(json) {
  const cand = json?.candidates?.[0];
  const text = (cand?.content?.parts || []).filter((p) => !p.thought).map((p) => p.text || '').join('');
  return { text, finishReason: cand?.finishReason || json?.promptFeedback?.blockReason || null };
}

function pad(v, n) { return String(v ?? '-').padEnd(n); }

function printSummary(s) {
  const row = (name, x) => console.log(`${pad(name, 24)}${pad(x.n, 5)}${pad(x.validPct + '%', 8)}${pad(x.p50, 8)}${pad(x.p95, 8)}${pad(x.max, 8)}`);
  console.log(`\n${pad('group', 24)}${pad('n', 5)}${pad('valid', 8)}${pad('p50 ms', 8)}${pad('p95 ms', 8)}${pad('max ms', 8)}`);
  row('ALL', s.overall);
  for (const [k, v] of Object.entries(s.byLanguage)) row(k, v);
  for (const [k, v] of Object.entries(s.byLevel)) row(k, v);
  for (const [k, v] of Object.entries(s.byLanguageLevel)) row(k, v);
  console.log(`\nTarget ${s.targetMs} ms: p50 ${s.p50Pass ? 'PASS' : 'FAIL'}, p95 ${s.p95Pass ? 'PASS' : 'FAIL'} (latency is client-side round trip, see README)`);
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const set = loadPromptSet(join(EVAL_DIR, 'prompts.json'));
  const problems = validatePromptSet(set);
  for (const p of set.prompts) for (const hit of findPersonalData(p.message)) problems.push(`${p.id}: contains ${hit}`);
  if (problems.length) throw new Error(`prompts.json is invalid:\n- ${problems.join('\n- ')}`);

  const sections = parsePromptSections(readFileSync(join(EVAL_DIR, 'system-prompt.md'), 'utf8'));
  let prompts = set.prompts.filter((p) => !opts.lang || p.targetLanguage === opts.lang);
  if (opts.limit) prompts = prompts.slice(0, opts.limit);
  const requests = prompts.map((p) => ({ p, body: buildRequestBody(buildSystemPrompt(sections, p, set.levelMapping), p.message, { temperature: opts.temperature }) }));

  if (opts.dryRun) {
    console.log(`Dry run OK: ${requests.length} requests built for ${opts.model}, no API calls made.`);
    return;
  }

  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error('GEMINI_API_KEY is not set. Put it in GG/Backend/.env or export it (never commit it).');

  console.log(`Running ${requests.length} prompts against ${opts.model} (about ${Math.ceil((requests.length * MIN_GAP_MS) / 60000)} min, uses ${requests.length} of the daily free-tier requests).`);
  const results = [];
  let lastStart = 0;
  let failures = 0;
  for (const { p, body } of requests) {
    const wait = lastStart + MIN_GAP_MS - performance.now();
    if (wait > 0) await sleep(wait);
    lastStart = performance.now();

    let call = await callGemini(opts.model, key, body);
    let retried = false;
    if (call.status === 429) {
      retried = true;
      await sleep(retryDelayMs(call.text));
      lastStart = performance.now();
      call = await callGemini(opts.model, key, body);
    }

    const rec = { id: p.id, targetLanguage: p.targetLanguage, level: p.level, category: p.category, status: call.status, latencyMs: call.latencyMs, retried, finishReason: null, usage: null, rawText: null, valid: false, parsed: false, error: null, value: null };
    if (call.status === 200) {
      let json = null;
      try { json = JSON.parse(call.text); } catch { rec.error = 'response body is not JSON'; }
      if (json) {
        const { text, finishReason } = readModelText(json);
        const u = json.usageMetadata || {};
        Object.assign(rec, { finishReason, usage: { prompt: u.promptTokenCount, output: u.candidatesTokenCount, thoughts: u.thoughtsTokenCount, total: u.totalTokenCount }, rawText: text });
        Object.assign(rec, checkReply(text));
      }
    } else {
      rec.error = redact(`HTTP ${call.status}: ${call.text.slice(0, 300)}`, key);
    }
    results.push(rec);
    failures = rec.status === 200 ? 0 : failures + 1;
    console.log(`${rec.id}  ${pad(rec.status, 8)}${pad(rec.latencyMs + ' ms', 9)}${rec.valid ? 'valid' : 'INVALID ' + (rec.error || '')}${retried ? '  (retried after 429)' : ''}`);
    if (failures >= MAX_CONSECUTIVE_FAILURES) {
      console.error(`Stopping after ${MAX_CONSECUTIVE_FAILURES} failures in a row to save quota.`);
      break;
    }
  }

  const summary = summarize(results);
  printSummary(summary);

  const stamp = new Date().toISOString().slice(0, 10);
  const rawDir = join(opts.out, 'raw');
  mkdirSync(rawDir, { recursive: true });
  const base = `${opts.model}-${stamp}`;
  const meta = { model: opts.model, date: stamp, temperature: opts.temperature, promptSetVersion: set.version, node: process.version, note: 'latency = client-side round trip from the machine that ran the script' };
  writeFileSync(join(rawDir, `${base}.json`), JSON.stringify({ meta, summary, results }, null, 2) + '\n');
  writeFileSync(join(rawDir, `${base}-grading-sheet.csv`), toGradingCsv(prompts, results));
  console.log(`\nWrote ${join(rawDir, base)}.json and ${base}-grading-sheet.csv`);
}

main().catch((e) => {
  console.error(redact(e.message, process.env.GEMINI_API_KEY));
  process.exit(1);
});
