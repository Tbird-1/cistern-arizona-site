// Browser gate (Playwright + axe-core) against the local Vercel stand-in.
// For every built page, at 360 / 390 / 430 / 1440 px, in light and dark:
//   - axe-core: zero serious or critical violations (WCAG 2.2 A/AA + best practice)
//   - no horizontal scroll
//   - no request to any third-party origin
//   - phone widths: no interactive target under 44x44 px (inline text links exempt, WCAG 2.5.8)
//   - layout shift (CLS) after load and a full scroll, with font files delayed 1.5 s
//     (a fast localhost load would hide font-swap shifts): must be 0
// Plus, per page: a 320–1440 px width sweep (no horizontal scroll, no control
// orphaned on its own header row), JavaScript-off render, keyboard Tab walk
// (no traps, every focusable reached, focus ring at least 3:1 against its
// background), screenshots at 390 and 1440 px; and site-wide: theme choice persists
// and is applied on the first painted frame (both OS/saved mismatches), and /index
// redirects to the Needs Index.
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

const FONT_DELAY_MS = 1500;
// Below 600 px the Stage 1 header is a temporary wrapped nav; Stage 3 replaces it
// with the phone menu and lowers this to 320 so the orphan check covers every width.
const ORPHAN_CHECK_FROM = 600;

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
  if (opts.delayFonts) {
    await page.route('**/*.woff2', async (route) => {
      await new Promise((r) => setTimeout(r, FONT_DELAY_MS));
      await route.continue();
    });
  }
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
      const { ctx, page, thirdParty } = await newPage({ width, theme, delayFonts: true });
      const res = await page.goto(url, { waitUntil: 'networkidle' });
      const r = { status: res?.status() };
      if (r.status !== 200) fail(`${path} ${key}: HTTP ${r.status}`);

      await scrollThrough(page);
      await page.waitForTimeout(FONT_DELAY_MS + 300);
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

  // Width sweep: every 20 px from 320 to 1440 (catches in-between breakpoints such
  // as 1440 px at 200% zoom = 720 px). No horizontal scroll, and every header
  // control shares a row with at least one other header item.
  {
    const { ctx, page } = await newPage({ width: 1440 });
    await page.goto(url);
    const bad = [];
    for (let w = 320; w <= 1440; w += 20) {
      await page.setViewportSize({ width: w, height: 900 });
      const issue = await page.evaluate((checkOrphans) => {
        if (document.documentElement.scrollWidth > document.documentElement.clientWidth) return 'horizontal scroll';
        if (!checkOrphans) return null;
        const items = [...document.querySelectorAll('header .brand, header nav li, header [data-theme-toggle]')]
          .filter((el) => el.getClientRects().length)
          .map((el) => ({ el, r: el.getBoundingClientRect() }));
        for (const a of items) {
          const shares = items.some((b) => b !== a && Math.abs(b.r.top + b.r.height / 2 - (a.r.top + a.r.height / 2)) < 12);
          if (!shares) return `orphaned header control: ${(a.el.getAttribute('aria-label') || a.el.textContent || '').trim().slice(0, 30)}`;
        }
        return null;
      }, w >= ORPHAN_CHECK_FROM);
      if (issue) bad.push(`${w}px ${issue}`);
    }
    report.pages[path].sweep = bad;
    for (const b of bad) fail(`${path} sweep: ${b}`);
    await ctx.close();
  }

  // JavaScript off: content, footer notice and nav must render; JS-only controls must be hidden.
  {
    const { ctx, page } = await newPage({ width: 390, js: false });
    await page.goto(url);
    const nojs = await page.evaluate(() => ({
      h1: document.querySelector('h1')?.textContent?.trim() || null,
      h1Visible: !!document.querySelector('h1')?.getClientRects().length,
      notice: (() => {
        const el = document.querySelector('[data-legal-notice]');
        if (!el) return false;
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        // Readable, not merely present: rules out visually-hidden or 1px tricks.
        return r.width >= 200 && r.height >= 16 && parseFloat(cs.fontSize) >= 12 && cs.opacity !== '0' && cs.visibility === 'visible';
      })(),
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

  // Keyboard: Tab through the page. Fails on a focus trap (cap reached without
  // wrapping), on any visible focusable element never reached, and on a focus ring
  // with less than 3:1 contrast against the background behind it.
  {
    const { ctx, page } = await newPage({ width: 1440 });
    await page.goto(url);
    const expected = await page.evaluate(() => {
      const sel = 'a[href], button:not([disabled]), input:not([type=hidden]):not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';
      let n = 0;
      for (const el of document.querySelectorAll(sel)) {
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden' || el.closest('[inert],[hidden]')) continue;
        el.setAttribute('data-gate-focusable', String(n++));
      }
      return n;
    });
    const CAP = expected * 2 + 10;
    const stops = [];
    let wrapped = false;
    for (let i = 0; i < CAP; i++) {
      await page.keyboard.press('Tab');
      const s = await page.evaluate(() => {
        const el = document.activeElement;
        if (!el || el === document.body) return { end: true };
        const cs = getComputedStyle(el);
        const parse = (c) => {
          const m = c.match(/rgba?\(([^)]+)\)/);
          if (!m) return null;
          const [r, g, b, a = 1] = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
          return { r, g, b, a };
        };
        const lum = ({ r, g, b }) => {
          const f = (v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
          return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
        };
        // Background behind the ring: first opaque background up the tree, else the body/html.
        let bg = null;
        for (let n = el.parentElement; n && !bg; n = n.parentElement) {
          const c = parse(getComputedStyle(n).backgroundColor);
          if (c && c.a > 0.99) bg = c;
        }
        bg = bg || parse(getComputedStyle(document.body).backgroundColor) || { r: 255, g: 255, b: 255 };
        let ringContrast = 0;
        const oc = parse(cs.outlineColor);
        if (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) >= 2 && oc && oc.a > 0.99) {
          const [x, y] = [lum(oc), lum(bg)].sort((p, q) => q - p);
          ringContrast = (x + 0.05) / (y + 0.05);
        }
        const r = el.getBoundingClientRect();
        return {
          idx: el.getAttribute('data-gate-focusable'),
          tag: el.tagName.toLowerCase(),
          label: (el.getAttribute('aria-label') || el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 40),
          ringContrast: Math.round(ringContrast * 100) / 100,
          onScreen: r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth,
        };
      });
      if (s.end) {
        wrapped = true;
        break;
      }
      if (stops.length && s.idx !== null && s.idx === stops[0].idx) {
        wrapped = true;
        break;
      }
      stops.push(s);
    }
    report.keyboard[path] = stops;
    if (!wrapped) fail(`${path} keyboard: focus never left the page or wrapped after ${CAP} Tabs (possible focus trap)`);
    const reached = new Set(stops.map((s) => s.idx));
    const missed = [];
    for (let i = 0; i < expected; i++) if (!reached.has(String(i))) missed.push(i);
    if (missed.length) {
      const names = await page.evaluate((ids) => ids.map((i) => {
        const el = document.querySelector(`[data-gate-focusable="${i}"]`);
        return `${el.tagName.toLowerCase()} "${(el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 30)}"`;
      }), missed);
      fail(`${path} keyboard: never reached by Tab: ${names.join(', ')}`);
    }
    if (stops[0]?.label !== 'Skip to content') fail(`${path} keyboard: first Tab stop is not the skip link (got "${stops[0]?.label}")`);
    for (const s of stops) {
      if (s.ringContrast < 3) fail(`${path} keyboard: focus ring on ${s.tag} "${s.label}" is ${s.ringContrast}:1 against its background (needs 3:1)`);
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

// Theme: toggle persists across navigation; the saved theme is applied on the very
// first painted frame (sampled in requestAnimationFrame from an init script) for
// both mismatches between the OS setting and the saved choice; theme-color follows it.
const GROUND = { light: 'rgb(247, 244, 239)', dark: 'rgb(12, 26, 28)' };
{
  const { ctx, page } = await newPage({ width: 1440, theme: 'light' });
  await page.goto(BASE + '/');
  await page.click('[data-theme-toggle]');
  const afterClick = await page.evaluate(() => document.documentElement.dataset.theme);
  const pressed = await page.getAttribute('[data-theme-toggle]', 'aria-pressed');
  await page.goto(BASE + '/index/');
  const persisted = await page.evaluate(() => document.documentElement.dataset.theme);
  report.site.theme = { afterClick, pressed, persisted };
  if (afterClick !== 'dark' || pressed !== 'true') fail(`theme: toggle did not switch to dark (theme=${afterClick}, aria-pressed=${pressed})`);
  if (persisted !== 'dark') fail(`theme: choice did not persist across navigation (got ${persisted})`);
  await ctx.close();
}
for (const [os, saved] of [['light', 'dark'], ['dark', 'light']]) {
  const { ctx, page } = await newPage({ width: 1440, theme: os });
  await page.goto(BASE + '/');
  await page.evaluate((t) => localStorage.setItem('theme', t), saved);
  await page.addInitScript(() => {
    window.__frames = [];
    const sample = () => {
      if (document.body) window.__frames.push(getComputedStyle(document.body).backgroundColor);
      if (window.__frames.length < 3) requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  });
  await page.goto(BASE + '/index/');
  await page.waitForTimeout(200);
  const frames = await page.evaluate(() => window.__frames);
  const themeColor = await page.evaluate(() => [...document.querySelectorAll('meta[name=theme-color]')].map((m) => m.content));
  report.site[`firstPaint_os-${os}_saved-${saved}`] = { frames, themeColor };
  if (!frames?.length) fail(`theme (OS ${os}, saved ${saved}): no painted frame was sampled`);
  else if (frames[0] !== GROUND[saved]) fail(`theme (OS ${os}, saved ${saved}): first painted frame was ${frames[0]}, expected ${GROUND[saved]} (flash of wrong theme)`);
  const expectColor = saved === 'dark' ? '#0C1A1C' : '#F7F4EF';
  if (themeColor.some((c) => c.toUpperCase() !== expectColor)) fail(`theme (OS ${os}, saved ${saved}): theme-color is ${themeColor.join(', ')}, expected ${expectColor}`);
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
