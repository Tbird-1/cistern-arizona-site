// Contrast gate: checks every foreground/background token pair the site uses,
// in both themes, and that the two dark-theme blocks in tokens.css are identical.
// Text needs 4.5:1 (WCAG 1.4.3, CLAUDE.md). UI boundaries and focus rings need 3:1 (WCAG 1.4.11).
// Usage: node scripts/gate/contrast.mjs   (exit code 1 on any failure)
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../../src/styles/tokens.css', import.meta.url), 'utf8');

function block(startPattern) {
  const start = css.search(startPattern);
  if (start < 0) throw new Error(`token block not found: ${startPattern}`);
  // For the @media block, the declarations live in the nested rule.
  let i = css.indexOf('{', start);
  if (css.slice(start, i).startsWith('@media')) i = css.indexOf('{', i + 1);
  const end = css.indexOf('}', i);
  const vars = {};
  for (const m of css.slice(i + 1, end).matchAll(/--([\w-]+):\s*([^;]+);/g)) vars[m[1]] = m[2].trim();
  return vars;
}

const light = block(/^:root \{/m);
const darkMedia = block(/@media \(prefers-color-scheme: dark\)/);
const darkAttr = block(/^:root\[data-theme='dark'\] \{/m);

const problems = [];
for (const k of new Set([...Object.keys(darkMedia), ...Object.keys(darkAttr)])) {
  if (darkMedia[k] !== darkAttr[k]) problems.push(`dark blocks differ for --${k}: ${darkMedia[k]} vs ${darkAttr[k]}`);
}
for (const k of Object.keys(darkMedia)) if (!(k in light)) problems.push(`--${k} is dark-only (no light value)`);

function rgb(hex) {
  const h = hex.replace('#', '');
  if (!/^[0-9a-f]{6}$/i.test(h)) throw new Error(`not a 6-digit hex: ${hex}`);
  return [0, 2, 4].map((o) => parseInt(h.slice(o, o + 2), 16) / 255);
}
function lum(hex) {
  const [r, g, b] = rgb(hex).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function ratio(a, b) {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

// [foreground, background, minimum, where it is used]
const TEXT = 4.5;
const UI = 3;
const PAIRS = [
  // Body text, headings and the county table
  ['ink', 'ground', TEXT, 'body text and headings on the page'],
  ['ink', 'surface', TEXT, 'text on cards, the chart panel and the county table'],
  ['ink', 'tint', TEXT, '"Why Cistern?" heading on the tint panel'],
  ['muted', 'ground', TEXT, 'secondary text on the page'],
  ['muted', 'surface', TEXT, 'secondary text on cards; table column headers'],
  ['muted', 'tint', TEXT, 'secondary text on the tint panel'],
  ['caption', 'ground', TEXT, 'small labels and footer text on the page'],
  ['caption', 'surface', TEXT, 'chart note, table caption, form help text'],
  ['caption', 'tint', TEXT, 'captions on the tint panel'],
  ['on-tint', 'tint', TEXT, '"Why Cistern?" body and form notices'],
  ['primary', 'ground', TEXT, 'accent text (step numbers, current nav link) on the page'],
  ['primary', 'surface', TEXT, 'accent text on cards'],
  ['primary', 'tint', TEXT, 'current menu item on a hovered (tint) row'],
  // Links
  ['link', 'ground', TEXT, 'links on the page'],
  ['link', 'surface', TEXT, 'links on cards'],
  ['link-hover', 'ground', TEXT, 'hovered links on the page'],
  ['link-hover', 'surface', TEXT, 'hovered links on cards'],
  // Buttons
  ['on-primary', 'primary', TEXT, 'primary button label; phone timeline numbers'],
  ['on-primary', 'primary-hover', TEXT, 'hovered primary button label'],
  ['primary', 'ground', UI, 'primary button boundary on the page'],
  ['primary', 'surface', UI, 'primary button boundary on the form card'],
  ['ink', 'ground', UI, 'secondary button outline'],
  ['ground', 'ink', TEXT, 'secondary button hover (inverted)'],
  // Waitlist band
  ['on-band', 'band', TEXT, 'waitlist band heading'],
  ['on-band-muted', 'band', TEXT, 'waitlist band body text'],
  ['on-band', 'band', UI, 'focus ring on the waitlist band (outline uses --on-band there)'],
  // Index bars (bar vs track and vs the panel; the number beside each bar is ink text)
  ['bar-fill', 'bar-track', UI, 'bar fill against its track'],
  ['bar-fill', 'surface', UI, 'bar fill against the chart panel'],
  // Form
  ['field-border', 'surface', UI, 'form field boundary'],
  ['primary', 'surface', UI, 'focused form field border'],
  ['error-text', 'surface', TEXT, 'inline form error text'],
  ['error', 'surface', UI, 'invalid field border'],
  ['ink', 'error-tint', TEXT, 'form error notice'],
  // Focus rings
  ['focus-ring', 'ground', UI, 'focus ring on the page'],
  ['focus-ring', 'surface', UI, 'focus ring on cards, the table and the form'],
  ['focus-ring', 'tint', UI, 'focus ring on the tint panel and hovered rows'],
];

const rows = [];
for (const [name, theme] of [['light', light], ['dark', darkMedia]]) {
  for (const [fg, bg, min, use] of PAIRS) {
    if (!theme[fg] || !theme[bg]) {
      problems.push(`${name}: missing token --${fg} or --${bg}`);
      continue;
    }
    const r = ratio(theme[fg], theme[bg]);
    const ok = r >= min;
    rows.push({ theme: name, fg, bg, ratio: r.toFixed(2), min, ok: ok ? 'pass' : 'FAIL', use });
    if (!ok) problems.push(`${name}: --${fg} on --${bg} is ${r.toFixed(2)}:1, needs ${min}:1 (${use})`);
  }
}

if (process.argv.includes('--table')) console.table(rows);
if (problems.length) {
  console.error(`contrast: ${problems.length} problem(s)\n- ` + problems.join('\n- '));
  process.exit(1);
}
const minText = Math.min(...rows.filter((r) => r.min === TEXT).map((r) => +r.ratio));
console.log(`contrast: ${rows.length} pairs pass in both themes (lowest text pair ${minText.toFixed(2)}:1)`);
