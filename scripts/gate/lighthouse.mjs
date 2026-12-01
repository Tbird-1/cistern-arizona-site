// Lighthouse (mobile preset, simulated throttling) on every built page, 3 runs each,
// reporting the median per category. Pass bar: 95+ in all four categories.
// Runs against the local production build (scripts/serve.mjs) so host preview
// toolbars cannot skew the scores; Stage 8 re-measures the production URL.
// Usage: node scripts/gate/lighthouse.mjs [baseURL] [runs]   (defaults http://127.0.0.1:4321, 3)
import lighthouse from 'lighthouse';
import * as chromeLauncher from 'chrome-launcher';
import { chromium } from 'playwright';
import { writeFileSync, mkdirSync } from 'node:fs';
import { builtPages, REPORT_DIR } from './pages.mjs';

const BASE = (process.argv[2] || 'http://127.0.0.1:4321').replace(/\/$/, '');
const RUNS = Number(process.argv[3] || 3);
const CATS = ['performance', 'accessibility', 'best-practices', 'seo'];
const MIN = 95;
// LH_PRESET=desktop uses Lighthouse's desktop preset; the default is mobile. (run.mjs runs both when LH_PRESET=both.)
const DESKTOP = process.env.LH_PRESET === 'desktop';
const config = DESKTOP ? (await import('lighthouse/core/config/desktop-config.js')).default : undefined;
// The 404 page is noindex on purpose (it must never appear in search results), which
// Lighthouse scores as an SEO failure ("is-crawlable"). That one audit, on that one
// page, is the only exception: any other failing audit in that category still fails
// the gate (audits from other categories, such as performance insights, do not count
// against an SEO exception; the other categories must reach 95 on their own).
const EXPECTED_FAILURES = { '/404.html': { seo: ['is-crawlable'] } };

const chrome = await chromeLauncher.launch({
  chromePath: chromium.executablePath(),
  chromeFlags: ['--headless=new', '--no-sandbox'],
});

const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
const results = {};
const problems = [];

for (const { path } of builtPages()) {
  const runs = [];
  for (let i = 0; i < RUNS; i++) {
    const { lhr } = await lighthouse(BASE + path, { port: chrome.port, output: 'json', logLevel: 'error', onlyCategories: CATS }, config);
    runs.push({
      scores: Object.fromEntries(CATS.map((c) => [c, Math.round((lhr.categories[c].score ?? 0) * 100)])),
      lcp: lhr.audits['largest-contentful-paint'].numericValue,
      cls: lhr.audits['cumulative-layout-shift'].numericValue,
      tbt: lhr.audits['total-blocking-time'].numericValue,
      failing: Object.values(lhr.audits)
        .filter((a) => a.score !== null && a.score < 0.9 && a.scoreDisplayMode !== 'informative' && a.scoreDisplayMode !== 'notApplicable')
        .map((a) => a.id),
      // The same, per category, so an expected exception is judged only against the
      // audits of the category it is for.
      failingByCat: Object.fromEntries(
        CATS.map((c) => [
          c,
          lhr.categories[c].auditRefs
            .map((ref) => lhr.audits[ref.id])
            .filter((a) => a && a.score !== null && a.score < 0.9 && a.scoreDisplayMode !== 'informative' && a.scoreDisplayMode !== 'notApplicable')
            .map((a) => a.id),
        ]),
      ),
    });
  }
  const med = Object.fromEntries(CATS.map((c) => [c, median(runs.map((r) => r.scores[c]))]));
  results[path] = {
    median: med,
    lcpMs: Math.round(median(runs.map((r) => r.lcp))),
    cls: median(runs.map((r) => r.cls)),
    tbtMs: Math.round(median(runs.map((r) => r.tbt))),
    runs: runs.map((r) => r.scores),
    failingAudits: [...new Set(runs.flatMap((r) => r.failing))],
  };
  for (const c of CATS) {
    if (med[c] >= MIN) continue;
    const allowed = EXPECTED_FAILURES[path]?.[c];
    const failing = [...new Set(runs.flatMap((r) => r.failingByCat[c]))];
    if (allowed && failing.length && failing.every((id) => allowed.includes(id))) {
      results[path].expected = `${c} ${med[c]}: only ${failing.join(', ')} fails (noindex by design)`;
      continue;
    }
    problems.push(`${path}: ${c} median ${med[c]} (< ${MIN}); failing audits: ${failing.join(', ')}`);
  }
  console.log(`lighthouse ${path}: ${CATS.map((c) => `${c} ${med[c]}`).join(' · ')} · LCP ${results[path].lcpMs} ms · CLS ${results[path].cls} · TBT ${results[path].tbtMs} ms`);
}

await chrome.kill();
mkdirSync(REPORT_DIR, { recursive: true });
writeFileSync(REPORT_DIR + `lighthouse-${DESKTOP ? 'desktop' : 'mobile'}.json`, JSON.stringify({ base: BASE, runs: RUNS, preset: DESKTOP ? 'desktop' : 'mobile (default)', results }, null, 2));
if (problems.length) {
  console.error(`lighthouse: ${problems.length} problem(s)\n- ` + problems.join('\n- '));
  process.exit(1);
}
console.log(`lighthouse: all pages ${MIN}+ in all four categories (median of ${RUNS})`);
