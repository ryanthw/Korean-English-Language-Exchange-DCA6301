#!/usr/bin/env node
// WCAG contrast check for the color tokens in src/styles/theme.css (task 050).
// Run: npm run check:contrast
// Prints a Markdown table (paste it into the PR) and exits 1 if any pair is under 4.5:1.
// It reads only the :root and .dark blocks and only the value formats theme.css uses there
// (oklch(), #hex, var()). Anything else used by a checked token is an error, not a guess.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const THEME_PATH = fileURLToPath(new URL('../src/styles/theme.css', import.meta.url));
const MIN_RATIO = 4.5;
const FAMILIES = ['accent-blue', 'accent-green', 'accent-orange', 'accent-purple', 'accent-gold', 'success', 'warning', 'info'];

// [label, foreground token, background token]
const PAIRS = [
  ['muted-foreground on card (reference)', 'muted-foreground', 'card'],
  ['destructive on card', 'destructive', 'card'],
  ['destructive-foreground on destructive', 'destructive-foreground', 'destructive'],
  ...FAMILIES.flatMap((f) => [
    [`${f} on card`, f, 'card'],
    [`${f} on ${f}-soft`, f, `${f}-soft`],
    [`foreground on ${f}-soft`, 'foreground', `${f}-soft`],
    [`${f}-foreground on ${f}`, `${f}-foreground`, f],
  ]),
];

function readThemes(css) {
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const light = {};
  const darkOnly = {};
  // Innermost blocks only; the selectors we want (:root, .dark) are never nested.
  for (const [, selector, body] of clean.matchAll(/([^{};]+)\{([^{}]*)\}/g)) {
    const selectors = selector.split(',').map((s) => s.trim());
    const decls = Object.fromEntries(
      [...body.matchAll(/--([\w-]+)\s*:\s*([^;]+);/g)].map(([, name, value]) => [name, value.trim()]),
    );
    if (selectors.includes(':root')) Object.assign(light, decls);
    if (selectors.includes('.dark')) Object.assign(darkOnly, decls);
  }
  // In the app the dark class sits on <html>, so :root and .dark both apply and .dark wins.
  return { light, dark: { ...light, ...darkOnly } };
}

function resolve(vars, name, seen = new Set()) {
  if (seen.has(name)) throw new Error(`var() cycle at --${name}`);
  const value = vars[name];
  if (value === undefined) throw new Error(`--${name} is not defined`);
  const ref = value.match(/^var\(--([\w-]+)\)$/);
  return ref ? resolve(vars, ref[1], new Set(seen).add(name)) : value;
}

const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

// Returns linear sRGB [r, g, b], each clipped to 0..1.
function parseColor(value, name) {
  const hex = value.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hex) {
    const h = hex[1].length === 3 ? [...hex[1]].map((c) => c + c).join('') : hex[1];
    return [0, 2, 4].map((i) => toLinear(parseInt(h.slice(i, i + 2), 16) / 255));
  }
  const ok = value.match(/^oklch\(\s*([\d.]+)(%?)\s+([\d.]+)\s+([\d.]+)\s*\)$/);
  if (ok) {
    const L = ok[2] ? Number(ok[1]) / 100 : Number(ok[1]);
    const C = Number(ok[3]);
    const h = (Number(ok[4]) * Math.PI) / 180;
    const a = C * Math.cos(h);
    const b = C * Math.sin(h);
    // OKLab -> linear sRGB (Björn Ottosson's matrices)
    const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
    const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
    const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
    const rgb = [
      4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
      -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
      -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
    ];
    // Clip in gamma space, as a browser shows an out-of-gamut color on an sRGB screen.
    return rgb.map((c) => {
      const encoded = c <= 0.0031308 ? 12.92 * c : 1.055 * Math.abs(c) ** (1 / 2.4) * Math.sign(c) - 0.055;
      return toLinear(Math.min(1, Math.max(0, encoded)));
    });
  }
  throw new Error(`--${name}: unsupported color value "${value}"`);
}

const luminance = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

function contrast(vars, fg, bg) {
  const a = luminance(parseColor(resolve(vars, fg), fg));
  const b = luminance(parseColor(resolve(vars, bg), bg));
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

const themes = readThemes(readFileSync(THEME_PATH, 'utf8'));
let failures = 0;
console.log('| Pair | Light | Dark |');
console.log('|---|---|---|');
for (const [label, fg, bg] of PAIRS) {
  const cells = ['light', 'dark'].map((theme) => {
    const ratio = contrast(themes[theme], fg, bg);
    const pass = ratio >= MIN_RATIO;
    if (!pass) failures += 1;
    return `${ratio.toFixed(2)} ${pass ? '✅' : '❌'}`;
  });
  console.log(`| ${label} | ${cells.join(' | ')} |`);
}
console.log(`\n${failures === 0 ? 'All pairs pass' : `${failures} pair(s) fail`} (minimum ${MIN_RATIO}:1).`);
process.exit(failures === 0 ? 0 : 1);
