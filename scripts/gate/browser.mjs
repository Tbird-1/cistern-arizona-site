// Browser gate (Playwright + axe-core) against the local Vercel stand-in.
// For every built page, at 360 / 390 / 430 / 1440 px, in light and dark:
//   - axe-core: zero serious or critical violations (WCAG 2.2 A/AA + best practice)
//   - no horizontal scroll
//   - no request to any third-party origin
//   - phone widths: no interactive target under 44x44 px (inline text links exempt, WCAG 2.5.8)
//   - layout shift (CLS) after load and a full scroll: must be 0
// Plus, per page: JavaScript-off render, keyboard Tab walk with visible focus,
// screenshots at 390 and 1440 px; and site-wide: theme choice persists without a
// flash, and /index redirects to the Needs Index.
// Usage: node scripts/gate/browser.mjs [baseURL]   (default http://127.0.0.1:4321; start scripts/serve.mjs first)
import { chromium } from 'playwright';
import AxeBuilder from '@axe-core/playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { builtPages, REPORT_DIR } from './pages.mjs';

const BASE = (process.argv[2] || 'http://127.0.0.1:4321').replace(/\/$/, '');
const ORIGIN = new URL(BASE).origin;
const ALLOWED_THIRD_PARTY = (process.env.GATE_ALLOWED_ORIGINS || '').split(',').filter(Boolean);
const WIDTHS = [360, 390, 430, 1440];
const PHONE = new Set([360, 390, 430]);
const SHOT_WIDTHS = new Set([390, 1440]);
const THEMES = ['light', 'dark'];

const pages = builtPages().filter((p) => !p.path.endsWith('.html')); // 404.html etc. checked via a missing URL
const problems = [];
const report = { base: BASE, pages: {}, keyboard: {}, site: {} };
const fail = (msg) => problems.push(msg);
mkdirSync(REPORT_DIR + 'screens', { recursive: true });

const browser = await chromium.launch();

async function newPage(opts = {}) {
  const ctx = await browser.newContext({
    viewport: { width: opts.width || 1440, height: opts.width && PHONE.has(opts.width) ? 844 : 900 },
    deviceScaleFactor: opts.width && PHONE.has(opts.width) ? 2 : 1,
    hasTouch: !!(opts.width && PHONE.has(opts.width)),
    isMobile: !!(opts.width && PHONE.has(opts.width)),
    colorScheme: opts.theme || 'light',
    reducedMotion: opts.reducedMotion || 'no-preference',
    javaScriptEnabled: opts.js !== false,
  });
  const page = await ctx.newPage();
  const thirdParty = [];
  page.on('request', (r) => {
    const o = new URL(r.url()).origin;
    if (o !== ORIGIN && !o.startsWith('data:') && o !== 'null' && !ALLOWED_THIRD_PARTY.includes(o)) thirdParty.push(r.url());
  });
  await page.addInitScript(() => {
    window.__cls = 0;
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) if (!e.hadRecentInput) window.__cls += e.value;
    }).observe({ type: 'layout-shift', buffered: true });
  });
  return { ctx, page, thirdParty };
}

async function scrollThrough(page) {
  await page.evaluate(async () => {
    const step = Math.max(200, Math.floor(window.innerHeight * 0.8));
    for (let y = 0; y <= document.documentElement.scrollHeight; y += step) {
      window.scrollTo(0, y);
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    }
    window.scrollTo(0, 0);
  });
}

const SMALL_TARGETS = () => {
  const sel = 'a[href], button, input:not([type=hidden]), select, textarea, summary, [role=button], [tabindex]:not([tabindex="-1"])';
  const out = [];
  for (const el of document.querySelectorAll(sel)) {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') continue;
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) continue;
    if (el.classList.contains('skip-link')) continue; // off-screen until focused
    // WCAG 2.5.8 inline exception: links inside running text.
    if (el.tagName === 'A' && cs.display === 'inline' && el.closest('p, li, td, figcaption, dd')) continue;
    if (r.width < 44 - 0.5 || r.height < 44 - 0.5) {
      out.push(`${el.tagName.toLowerCase()} "${(el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 40)}" ${Math.round(r.width)}x${Math.round(r.height)}`);
    }
  }
  return out;
};

for (const { path } of pages) {
  const url = BASE + path;
  report.pages[path] = {};
  for (const width of WIDTHS) {
    for (const theme of THEMES) {
      const key = `${width}-${theme}`;
      const { ctx, page, thirdParty } = await newPage({ width, theme });
      const res = await page.goto(url, { waitUntil: 'networkidle' });
      const r = { status: res?.status() };
      if (r.status !== 200) fail(`${path} ${key}: HTTP ${r.status}`);

      await scrollThrough(page);
      await page.waitForTimeout(300);
      r.cls = await page.evaluate(() => window.__cls);
      if (r.cls > 0.001) fail(`${path} ${key}: layout shift ${r.cls.toFixed(4)}`);

      r.overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (r.overflow > 0) fail(`${path} ${key}: horizontal scroll (${r.overflow}px wider than viewport)`);

      const axe = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
        .analyze();
      r.axe = axe.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length, help: v.help }));
      for (const v of axe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')) {
        fail(`${path} ${key}: axe ${v.impact} ${v.id}: ${v.help} (${v.nodes.length} node(s)) e.g. ${v.nodes[0]?.target?.join(' ')}`);
      }

      if (PHONE.has(width)) {
        r.smallTargets = await page.evaluate(SMALL_TARGETS);
        for (const t of r.smallTargets) fail(`${path} ${key}: touch target under 44px: ${t}`);
      }

      r.thirdParty = [...thirdParty];
      for (const u of thirdParty) fail(`${path} ${key}: third-party request ${u}`);

      if (SHOT_WIDTHS.has(width)) {
        const name = `${path === '/' ? 'home' : path.replace(/\//g, '')}-${key}.png`;
        await page.screenshot({ path: `${REPORT_DIR}screens/${name}`, fullPage: true });
        r.screenshot = `screens/${name}`;
      }
      report.pages[path][key] = r;
      await ctx.close();
    }
  }

  // JavaScript off: content, footer notice and nav must render; JS-only controls must be hidden.
  {
    const { ctx, page } = await newPage({ width: 390, js: false });
    await page.goto(url);
    const nojs = await page.evaluate(() => ({
      h1: document.querySelector('h1')?.textContent?.trim() || null,
      h1Visible: !!document.querySelector('h1')?.getClientRects().length,
      notice: !!document.querySelector('[data-legal-notice]')?.getClientRects().length,
      navLinks: document.querySelectorAll('nav a[href]').length,
      toggleVisible: !!document.querySelector('[data-theme-toggle]')?.getClientRects().length,
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    }));
    report.pages[path].nojs = nojs;
    if (!nojs.h1Visible) fail(`${path} no-JS: h1 not visible`);
    if (!nojs.notice) fail(`${path} no-JS: legal notice not visible`);
    if (!nojs.navLinks) fail(`${path} no-JS: no nav links`);
    if (nojs.toggleVisible) fail(`${path} no-JS: theme toggle visible but cannot work`);
    if (nojs.overflow > 0) fail(`${path} no-JS: horizontal scroll`);
    await ctx.close();
  }

  // Keyboard: Tab through the page; every stop must show a visible focus indicator.
  {
    const { ctx, page } = await newPage({ width: 1440 });
    await page.goto(url);
    const stops = [];
    for (let i = 0; i < 80; i++) {
      await page.keyboard.press('Tab');
      const s = await page.evaluate(() => {
        const el = document.activeElement;
        if (!el || el === document.body) return null;
        const cs = getComputedStyle(el);
        const ring = cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) >= 2;
        const shadow = cs.boxShadow && cs.boxShadow !== 'none';
        const r = el.getBoundingClientRect();
        return {
          tag: el.tagName.toLowerCase(),
          label: (el.getAttribute('aria-label') || el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 40),
          visibleFocus: ring || !!shadow,
          onScreen: r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth,
        };
      });
      if (!s) break;
      if (stops.length && stops[0].tag === s.tag && stops[0].label === s.label && stops.length > 1) break;
      stops.push(s);
    }
    report.keyboard[path] = stops;
    if (stops[0]?.label !== 'Skip to content') fail(`${path} keyboard: first Tab stop is not the skip link (got "${stops[0]?.label}")`);
    for (const s of stops) {
      if (!s.visibleFocus) fail(`${path} keyboard: no visible focus on ${s.tag} "${s.label}"`);
      if (!s.onScreen) fail(`${path} keyboard: focused ${s.tag} "${s.label}" is off screen`);
    }
    // Skip link must move focus to main.
    await page.goto(url);
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    const afterSkip = await page.evaluate(() => document.activeElement?.id);
    if (afterSkip !== 'main') fail(`${path} keyboard: skip link did not move focus to #main (got "${afterSkip}")`);
    await ctx.close();
  }
}

// Theme: toggle persists across reload and navigation, applied before first paint.
{
  const { ctx, page } = await newPage({ width: 1440, theme: 'light' });
  await page.goto(BASE + '/');
  await page.click('[data-theme-toggle]');
  const afterClick = await page.evaluate(() => document.documentElement.dataset.theme);
  const pressed = await page.getAttribute('[data-theme-toggle]', 'aria-pressed');
  // Record the theme at the earliest point the document is parsed on the next load.
  await page.addInitScript(() => {
    document.addEventListener('readystatechange', () => {
      if (document.readyState === 'interactive' && window.__firstTheme === undefined) {
        window.__firstTheme = getComputedStyle(document.body).backgroundColor;
      }
    });
  });
  await page.goto(BASE + '/index/');
  const firstBg = await page.evaluate(() => window.__firstTheme);
  const persisted = await page.evaluate(() => document.documentElement.dataset.theme);
  report.site.theme = { afterClick, pressed, persisted, firstBg };
  if (afterClick !== 'dark' || pressed !== 'true') fail(`theme: toggle did not switch to dark (theme=${afterClick}, aria-pressed=${pressed})`);
  if (persisted !== 'dark') fail(`theme: choice did not persist across navigation (got ${persisted})`);
  if (firstBg && firstBg !== 'rgb(12, 26, 28)') fail(`theme: first paint background was ${firstBg}, expected dark ground (flash of wrong theme)`);
  await ctx.close();
}

// Redirect: /index must land on the Needs Index, never the home page.
{
  const { ctx, page } = await newPage({ width: 1440 });
  const res = await page.goto(BASE + '/index');
  const h1 = await page.textContent('h1');
  report.site.redirect = { finalUrl: page.url(), status: res?.status(), h1 };
  if (!page.url().endsWith('/index/') || !/Needs Index/.test(h1 || '')) fail(`redirect: /index ended at ${page.url()} with h1 "${h1}"`);
  await ctx.close();
}

await browser.close();
report.problems = problems;
writeFileSync(REPORT_DIR + 'browser.json', JSON.stringify(report, null, 2));

const combos = pages.length * WIDTHS.length * THEMES.length;
console.log(`browser: ${pages.length} page(s) x ${WIDTHS.length} widths x ${THEMES.length} themes = ${combos} runs`);
for (const [p, ks] of Object.entries(report.keyboard)) console.log(`browser: keyboard ${p}: ${ks.length} Tab stops: ${ks.map((k) => k.label).join(' → ')}`);
if (problems.length) {
  console.error(`browser: ${problems.length} problem(s)\n- ` + problems.join('\n- '));
  process.exit(1);
}
console.log('browser: axe, overflow, third-party, touch targets, CLS, no-JS, keyboard, theme and redirect checks pass');
