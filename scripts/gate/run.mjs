// Runs the full stage gate: build, then every check, against the local Vercel stand-in.
// Writes machine-readable results to gate-report/ and a summary to gate-report/summary.md.
// Usage: npm run gate   (add --skip-lighthouse for a faster local loop)
import { spawn, spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { REPORT_DIR } from './pages.mjs';

// A free port, chosen by the OS, so the gate never tests a dev server that
// happens to be listening on a well-known port.
const PORT = await new Promise((resolve) => {
  const s = createServer();
  s.listen(0, '127.0.0.1', () => {
    const { port } = s.address();
    s.close(() => resolve(port));
  });
});
const BASE = `http://127.0.0.1:${PORT}`;
const SERVE_ID = `gate-${process.pid}-${PORT}`;
const node = process.execPath;
const skipLh = process.argv.includes('--skip-lighthouse');
const steps = [];

function run(name, cmd, args, env) {
  console.log(`\n▸ ${name}`);
  const r = spawnSync(cmd, args, { stdio: 'inherit', env: env || process.env });
  steps.push({ name, ok: r.status === 0 });
  return r.status === 0;
}

// Start clean so the summary can never show numbers from an earlier run.
rmSync(REPORT_DIR, { recursive: true, force: true });
mkdirSync(REPORT_DIR, { recursive: true });
run('secret scan', node, ['scripts/gate/secrets.mjs']);
run('contrast', node, ['scripts/gate/contrast.mjs']);
run('style rules: token colors, type scale, one radius, no shadows', node, ['scripts/gate/style-rules.mjs']);
run('waitlist handler unit test: method, origin, content type, size, fields, honeypot, timeout, no key or PII leaked', node, ['scripts/gate/waitlist-unit.mjs']);
run('Index calculation unit test: sums to the pool, $500 minimum, 10% rural reserve, whole dollars, scores 0-100', node, ['scripts/gate/allocation-unit.mjs']);
run('data check: the Index table equals the recorded test run', node, ['scripts/data-check.mjs']);
if (!run('build', 'npx', ['astro', 'build'])) {
  console.error('build failed; stopping');
  process.exit(1);
}
run('built HTML: legal, third-party, placeholders, no inline script/style, double opt-in copy', node, ['scripts/gate/check-built.mjs']);
run('internal links and fragments', node, ['scripts/gate/links.mjs']);

const server = spawn(node, ['scripts/serve.mjs', String(PORT)], {
  stdio: ['ignore', 'ignore', 'inherit'],
  env: { ...process.env, GATE_SERVE_ID: SERVE_ID },
});
let serverExit = null;
server.on('exit', (code) => (serverExit = code));
let ready = false;
for (let i = 0; i < 100 && serverExit === null; i++) {
  try {
    const r = await fetch(BASE + '/');
    if (r.headers.get('x-gate-serve') === SERVE_ID) {
      ready = true;
      break;
    }
  } catch {
    /* not listening yet */
  }
  await new Promise((r) => setTimeout(r, 100));
}
if (!ready) {
  console.error(`gate server did not start on ${BASE} (exit code ${serverExit}); stopping`);
  server.kill();
  process.exit(1);
}
const browserEnv = { ...process.env, GATE_SERVE_ID: SERVE_ID };
try {
  run('browser: axe, layout, touch, CLS, no-JS, keyboard, theme, 404, single-page checks', node, ['scripts/gate/browser.mjs', BASE], browserEnv);
  run('responsive: 320 to 1440 px, overflow, table, targets, anchors, structure, text spacing, zoom, screenshots', node, ['scripts/gate/responsive.mjs', BASE], browserEnv);
  run('security: headers on every response, CSP enforced in the browser with 0 violations', node, ['scripts/gate/security.mjs', BASE], browserEnv);
  if (serverExit !== null) {
    steps.push({ name: 'gate server stayed up', ok: false });
    console.error(`gate server exited early (code ${serverExit})`);
  }
  if (!skipLh) {
    // LH_PRESET=both (CI) runs mobile and desktop; otherwise just the one named (default mobile).
    const presets = process.env.LH_PRESET === 'both' ? ['mobile', 'desktop'] : [process.env.LH_PRESET === 'desktop' ? 'desktop' : 'mobile'];
    for (const preset of presets) run(`lighthouse (${preset}, median of 3)`, node, ['scripts/gate/lighthouse.mjs', BASE, '3'], { ...process.env, LH_PRESET: preset });
  }
} finally {
  server.kill();
}

const read = (f) => (existsSync(REPORT_DIR + f) ? JSON.parse(readFileSync(REPORT_DIR + f, 'utf8')) : null);
const lhs = ['mobile', 'desktop'].map((p) => read(`lighthouse-${p}.json`)).filter(Boolean);
const br = read('browser.json');
const ph = read('placeholders.json') || [];
const lines = ['## Gate results', '', '| Check | Result |', '|---|---|', ...steps.map((s) => `| ${s.name} | ${s.ok ? 'pass' : '**FAIL**'} |`), ''];
for (const lh of lhs) {
  lines.push(`### Lighthouse (${lh.preset === 'desktop' ? 'desktop' : 'mobile'}, median of 3, local production build)`, '', '| Page | Perf | A11y | Best pr. | SEO | LCP | CLS | TBT |', '|---|---|---|---|---|---|---|---|');
  for (const [p, r] of Object.entries(lh.results)) {
    const m = r.median;
    lines.push(`| \`${p}\` | ${m.performance} | ${m.accessibility} | ${m['best-practices']} | ${m.seo}${r.expected ? '*' : ''} | ${r.lcpMs} ms | ${r.cls} | ${r.tbtMs} ms |`);
  }
  for (const [p, r] of Object.entries(lh.results)) if (r.expected) lines.push('', `* \`${p}\`: ${r.expected}.`);
  lines.push('');
}
if (br) {
  const axeCounts = { serious: 0, critical: 0, moderate: 0, minor: 0 };
  for (const page of Object.values(br.pages)) for (const [k, r] of Object.entries(page)) if (k !== 'nojs') for (const v of r.axe || []) axeCounts[v.impact] += v.nodes;
  lines.push(
    `### Accessibility (axe-core, ${Object.keys(br.pages).length} pages × 4 widths × 2 themes)`,
    '',
    `critical ${axeCounts.critical} · serious ${axeCounts.serious} · moderate ${axeCounts.moderate} · minor ${axeCounts.minor}`,
    '',
    '### Keyboard (Tab order, every stop has a visible focus ring)',
    '',
    ...Object.entries(br.keyboard).map(([p, ks]) => `- \`${p}\`: ${ks.map((k) => k.label).join(' → ')}`),
    '',
  );
}
const todo = ph.filter((p) => !p.filled);
lines.push(
  '### Placeholders (from src/config/site.ts)',
  '',
  ...(todo.length ? [`Warning: ${todo.length} fact(s) not filled in yet. They fail the gate with PLACEHOLDERS_STRICT=1 (before launch).`, '', ...todo.map((p) => `- \`${p.marker}\` ${p.name}: ${p.usedIn}`)] : ['- none']),
  '',
);
writeFileSync(REPORT_DIR + 'summary.md', lines.join('\n'));
console.log('\n' + lines.join('\n'));
process.exit(steps.every((s) => s.ok) ? 0 : 1);
