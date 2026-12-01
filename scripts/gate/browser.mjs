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
// background, focused element not hidden under the sticky header); and site-wide:
// theme choice persists and is applied on the first painted frame (both OS/saved
// mismatches), and the removed /index route ends at the 404 page.
// The single-page checks (first-screen CTA, numbers vs the JSON, test-run labels,
// duplicated copy, <details>, phone menu, method link, nav indicator, waitlist
// outcomes, reduced-motion axe, screenshots) are in the "Single page" block below.
// Usage: node scripts/gate/browser.mjs [baseURL]   (default http://127.0.0.1:4321; start scripts/serve.mjs first)
import { chromium } from 'playwright';
import AxeBuilder from '@axe-core/playwright';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { builtPages, REPORT_DIR } from './pages.mjs';

const BASE = (process.argv[2] || 'http://127.0.0.1:4321').replace(/\/$/, '');
const ORIGIN = new URL(BASE).origin;
const ALLOWED_THIRD_PARTY = (process.env.GATE_ALLOWED_ORIGINS || '').split(',').filter(Boolean);
const WIDTHS = [360, 390, 430, 1440];
// Real device heights, so "first screen" means what a phone actually shows.
const HEIGHT = { 360: 640, 390: 844, 430: 932, 1440: 900 };
const PHONE = new Set([360, 390, 430]);
const THEMES = ['light', 'dark'];

const pages = builtPages(); // "/" and "/404.html"
const problems = [];
const report = { base: BASE, pages: {}, keyboard: {}, site: {} };
const fail = (msg) => problems.push(msg);
mkdirSync(REPORT_DIR + 'screens', { recursive: true });

const browser = await chromium.launch();

const FONT_DELAY_MS = 1500;
const ORPHAN_CHECK_FROM = 320;

// Each browser context looks like a separate visitor (198.51.100.0/24 is a documentation range).
let visitor = 0;
const visitorIp = () => `198.51.100.${(++visitor % 250) + 1}`;

async function newPage(opts = {}) {
  const ctx = await browser.newContext({
    viewport: { width: opts.width || 1440, height: opts.height || HEIGHT[opts.width] || 900 },
    deviceScaleFactor: opts.width && PHONE.has(opts.width) ? 2 : 1,
    hasTouch: !!(opts.width && PHONE.has(opts.width)),
    isMobile: !!(opts.width && PHONE.has(opts.width)),
    colorScheme: opts.theme || 'light',
    reducedMotion: opts.reducedMotion || 'no-preference',
    javaScriptEnabled: opts.js !== false,
    extraHTTPHeaders: { 'x-forwarded-for': visitorIp(), ...(opts.headers || {}) },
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
    if (!el.checkVisibility({ visibilityProperty: true }) || el.closest('[aria-hidden="true"]')) continue;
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
        const items = [...document.querySelectorAll('header .brand, header nav li:not([aria-hidden]), header .btn, header [data-theme-toggle], header [data-menu-open]')]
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

  // Line length (CLAUDE.md: body text around 60–70 characters per line). With every
  // <details> open, count the characters on each rendered line of each paragraph.
  // No line may pass 72; at 1440 a paragraph capped by the measure that wraps to 3+
  // lines at the full measure must reach 55, so the measure can't be set too narrow either.
  // Also D11 "one text at every width": no paragraph, heading or list item in main
  // or the footer may be shown at one width and hidden at another.
  {
    const { ctx, page } = await newPage({ width: 1440, reducedMotion: 'reduce' });
    await page.goto(url);
    await page.evaluate(() => document.fonts.ready);
    const shown = {};
    report.pages[path].lineLength = {};
    for (const w of [390, 600, 800, 1024, 1440]) {
      await page.setViewportSize({ width: w, height: 900 });
      const r = await page.evaluate(() => {
        for (const d of document.querySelectorAll('details')) d.open = true;
        const range = document.createRange();
        const long = [];
        const narrow = [];
        let widest = 0;
        for (const el of document.querySelectorAll('main p, footer p')) {
          if (!el.checkVisibility()) continue;
          const lines = new Map();
          const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
          for (let n; (n = walk.nextNode()); ) {
            for (let i = 0; i < n.length; i++) {
              range.setStart(n, i);
              range.setEnd(n, i + 1);
              const rc = range.getClientRects()[0];
              if (!rc || (rc.width === 0 && /\s/.test(n.data[i]))) continue;
              const k = Math.round(rc.top);
              lines.set(k, (lines.get(k) || '') + n.data[i]);
            }
          }
          const lens = [...lines.values()].map((s) => s.replace(/\s+/g, ' ').trim().length);
          if (!lens.length) continue;
          const max = Math.max(...lens);
          widest = Math.max(widest, max);
          const label = `"${el.textContent.trim().replace(/\s+/g, ' ').slice(0, 40)}…"`;
          if (max > 72) long.push(`${label} ${max} chars`);
          // Only where the measure is what limits the width (not a narrow card or column).
          const capped = [el, el.parentElement].find((e) => getComputedStyle(e).maxWidth !== 'none');
          const atMeasure = capped && capped.getBoundingClientRect().width >= parseFloat(getComputedStyle(capped).maxWidth) - 1;
          if (innerWidth >= 1440 && lens.length >= 3 && atMeasure && max < 55) {
            narrow.push(`${label} ${max} chars`);
          }
        }
        const visible = [...document.querySelectorAll('main p, main li, main h2, main h3, main figcaption, footer p')]
          .filter((el) => !el.closest('[hidden], dialog') && el.checkVisibility())
          .map((el) => el.textContent.trim().replace(/\s+/g, ' '));
        return { long, narrow, widest, visible };
      });
      report.pages[path].lineLength[w] = { widest: r.widest, long: r.long, narrow: r.narrow };
      for (const l of r.long) fail(`${path} ${w}: line longer than 72 characters: ${l}`);
      for (const l of r.narrow) fail(`${path} ${w}: measure too narrow, longest line only ${l}`);
      shown[w] = new Set(r.visible);
    }
    const all = new Set(Object.values(shown).flatMap((s) => [...s]));
    for (const t of all) {
      const missing = Object.keys(shown).filter((w) => !shown[w].has(t));
      if (missing.length) fail(`${path}: text hidden at ${missing.join(', ')} px but shown at other widths (D11): "${t.slice(0, 50)}"`);
    }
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
      navLinks: [...document.querySelectorAll('nav a[href]')].filter((a) => a.getClientRects().length).length,
      menuButtonVisible: !!document.querySelector('[data-menu-open]')?.getClientRects().length,
      toggleVisible: !!document.querySelector('[data-theme-toggle]')?.getClientRects().length,
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    }));
    report.pages[path].nojs = nojs;
    if (!nojs.h1Visible) fail(`${path} no-JS: h1 not visible`);
    if (!nojs.notice) fail(`${path} no-JS: legal notice not visible`);
    if (nojs.navLinks < 3) fail(`${path} no-JS: only ${nojs.navLinks} visible section links (need 3)`);
    if (nojs.menuButtonVisible) fail(`${path} no-JS: menu button visible but cannot open the menu`);
    if (nojs.toggleVisible) fail(`${path} no-JS: theme toggle visible but cannot work`);
    if (nojs.overflow > 0) fail(`${path} no-JS: horizontal scroll`);
    await ctx.close();
  }

  // Keyboard: Tab through the page. Fails on a focus trap (cap reached without
  // wrapping), on any visible focusable element never reached, and on a focus ring
  // with less than 3:1 contrast against the background behind it. Reduced motion,
  // so focus scrolling is instant and positions are final when measured.
  {
    const { ctx, page } = await newPage({ width: 1440, reducedMotion: 'reduce' });
    await page.goto(url);
    const expected = await page.evaluate(() => {
      const sel = 'a[href], button:not([disabled]), input:not([type=hidden]):not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';
      let n = 0;
      for (const el of document.querySelectorAll(sel)) {
        if (!el.checkVisibility({ visibilityProperty: true }) || el.closest('[inert],[hidden],[aria-hidden="true"]')) continue;
        if (el.getAttribute('tabindex') === '-1') continue;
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
        // WCAG 2.4.11: the focused element must not be hidden under the sticky header.
        const top = document.elementFromPoint(r.left + r.width / 2, Math.max(0, r.top) + Math.min(r.height, 8) / 2);
        const obscured = !!top && !el.contains(top) && !!top.closest('header') && !el.closest('header');
        return {
          obscured,
          idx: el.getAttribute('data-gate-focusable'),
          tag: el.tagName.toLowerCase(),
          label: (el.getAttribute('aria-label') || el.labels?.[0]?.textContent || el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 40),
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
      if (s.obscured) fail(`${path} keyboard: focused ${s.tag} "${s.label}" is hidden under the sticky header`);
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
// Expected ground colors come from tokens.css (the first --ground is light, the next dark),
// so this check follows the palette instead of hard-coding it.
const TOKEN_GROUNDS = [...readFileSync(new URL('../../src/styles/tokens.css', import.meta.url), 'utf8').matchAll(/--ground:\s*#([0-9a-f]{6})/gi)].map((m) => m[1]);
const hexToRgb = (h) => `rgb(${[0, 2, 4].map((o) => parseInt(h.slice(o, o + 2), 16)).join(', ')})`;
const GROUND = { light: hexToRgb(TOKEN_GROUNDS[0]), dark: hexToRgb(TOKEN_GROUNDS[1]) };
const GROUND_HEX = { light: '#' + TOKEN_GROUNDS[0].toUpperCase(), dark: '#' + TOKEN_GROUNDS[1].toUpperCase() };
{
  const { ctx, page } = await newPage({ width: 1440, theme: 'light' });
  await page.goto(BASE + '/');
  await page.click('[data-theme-toggle] >> visible=true');
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark', null, { timeout: 2000 }).catch(() => {});
  const afterClick = await page.evaluate(() => document.documentElement.dataset.theme);
  const pressed = await page.getAttribute('[data-theme-toggle] >> visible=true', 'aria-pressed');
  await page.reload();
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
  await page.reload();
  await page.waitForTimeout(200);
  const frames = await page.evaluate(() => window.__frames);
  const themeColor = await page.evaluate(() => [...document.querySelectorAll('meta[name=theme-color]')].map((m) => m.content));
  report.site[`firstPaint_os-${os}_saved-${saved}`] = { frames, themeColor };
  if (!frames?.length) fail(`theme (OS ${os}, saved ${saved}): no painted frame was sampled`);
  else if (frames[0] !== GROUND[saved]) fail(`theme (OS ${os}, saved ${saved}): first painted frame was ${frames[0]}, expected ${GROUND[saved]} (flash of wrong theme)`);
  const expectColor = GROUND_HEX[saved];
  if (themeColor.some((c) => c.toUpperCase() !== expectColor)) fail(`theme (OS ${os}, saved ${saved}): theme-color is ${themeColor.join(', ')}, expected ${expectColor}`);
  await ctx.close();
}

// Removed route: /index (Stage 1's stub) must end at the 404 page, which links home.
{
  const { ctx, page } = await newPage({ width: 1440 });
  const res = await page.goto(BASE + '/index');
  const h1 = await page.textContent('h1');
  const home = await page.locator('main a[href="/"]').count();
  report.site.removedIndex = { finalUrl: page.url(), status: res?.status(), h1, home };
  if (res?.status() !== 404 || !/not found/i.test(h1 || '') || !home) fail(`removed route: /index gave HTTP ${res?.status()} "${h1}" (want 404 page with a link home)`);
  await ctx.close();
}

// ---- Single page (Stage 2): checks specific to the one-page site ----
{
  const data = JSON.parse(readFileSync(new URL('../../data/index-v0.1.json', import.meta.url), 'utf8'));
  const counties = [...data.counties].sort((a, b) => b.severity - a.severity);
  const usd = (n) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(n);
  const sp = (report.singlePage = {});

  // 1. "Join the waitlist" fully visible in the first screen, uncovered, at every device size.
  sp.cta = {};
  for (const width of WIDTHS) {
    const { ctx, page } = await newPage({ width, reducedMotion: 'reduce' });
    await page.goto(BASE + '/');
    await page.evaluate(() => document.fonts.ready);
    const found = await page.evaluate(() => {
      for (const a of document.querySelectorAll('a[href$="#waitlist"]')) {
        const r = a.getBoundingClientRect();
        if (!r.width || r.top < 0 || r.bottom > innerHeight || r.left < 0 || r.right > innerWidth) continue;
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        if (hit && (hit === a || a.contains(hit))) return { text: a.textContent.trim(), bottom: Math.round(r.bottom) };
      }
      return null;
    });
    sp.cta[`${width}x${HEIGHT[width]}`] = found;
    if (!found) fail(`first screen ${width}x${HEIGHT[width]}: no fully visible "Join the waitlist" link`);
    await ctx.close();
  }

  // 2-4. Numbers vs the JSON, test-run labels, and no sentence rendered twice, at 390 and 1440.
  for (const width of [390, 1440]) {
    const { ctx, page } = await newPage({ width, reducedMotion: 'reduce' });
    await page.goto(BASE + '/');
    await page.evaluate(() => document.querySelectorAll('details').forEach((d) => (d.open = true)));
    const got = await page.evaluate(() => ({
      bars: [...document.querySelectorAll('.bar-row')].map((r) => ({
        county: r.querySelector('.bar-name').innerText.trim(),
        value: r.querySelector('.bar-value').innerText.trim(),
        // Rendered width as a share of the track (the bars use .bar-w-N classes, not
        // style attributes, for the CSP); computed width ignores the fill-in transform.
        width: `${Math.round((parseFloat(getComputedStyle(r.querySelector('.bar-fill')).width) / parseFloat(getComputedStyle(r.querySelector('.bar-track')).width)) * 100)}%`,
      })),
      rows: [...document.querySelectorAll('[data-details="counties"] tbody tr')].map((tr) => [...tr.children].map((c) => c.innerText.trim())),
      chartLabel: document.querySelector('[data-chart] [data-test-label="chart-label"]')?.innerText || '',
      note: document.querySelector('[data-chart] [data-test-label="chart-note"]')?.innerText || '',
      chartDesc: (() => {
        const fig = document.querySelector('[data-chart]');
        return (fig?.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean).map((id) => document.getElementById(id)?.innerText || '').join(' ');
      })(),
      caption: document.querySelector('[data-test-label="table-caption"]')?.innerText || '',
      captionIsCaption: (() => { const n = document.querySelector('[data-test-label="table-caption"]'); const t = document.querySelector('[data-details="counties"] table'); return !!n && !!n.id && t?.getAttribute('aria-labelledby') === n.id && !n.closest('.table-wrap'); })(),
      colHeaders: [...document.querySelectorAll('[data-details="counties"] thead th')].map((th) => ({ scope: th.getAttribute('scope'), align: getComputedStyle(th).textAlign })),
      rowHeaders: [...document.querySelectorAll('[data-details="counties"] tbody tr')].map((tr) => tr.children[0].tagName === 'TH' && tr.children[0].getAttribute('scope') === 'row'),
      numAlign: [...document.querySelectorAll('[data-details="counties"] tbody tr')].flatMap((tr) => [getComputedStyle(tr.children[1]).textAlign, getComputedStyle(tr.children[3]).textAlign]),
      stepNums: [...document.querySelectorAll('#how .steps .num')].map((n) => n.textContent.trim()),
      tabular: [...document.querySelectorAll('.bar-value, [data-details="counties"] td.num')].every((el) => getComputedStyle(el).fontVariantNumeric.includes('tabular-nums')),
    }));
    const expBars = counties.slice(0, 5).map((c) => ({ county: c.county, value: String(Math.round(c.severity)), width: `${Math.round(c.severity)}%` }));
    if (JSON.stringify(got.bars) !== JSON.stringify(expBars)) fail(`numbers ${width}: bar chart ${JSON.stringify(got.bars)} != JSON ${JSON.stringify(expBars)}`);
    const expRows = counties.map((c) => [c.county, c.severity.toFixed(1), c.rural ? 'Yes' : 'No', usd(c.grant) + (c.grant_before_minimum < data.minimum_grant_usd ? ' (minimum)' : '')]);
    if (JSON.stringify(got.rows) !== JSON.stringify(expRows)) fail(`numbers ${width}: county table does not match the JSON`);
    // The chart itself (visible text inside the figure) says it is a test run and not live grants.
    if (!/test run/i.test(got.chartLabel)) fail(`labels ${width}: chart caption lacks "Test run" ("${got.chartLabel}")`);
    if (!/not live grants/i.test(got.note)) fail(`labels ${width}: chart note lacks "not live grants" ("${got.note}")`);
    if (!/not live grants/i.test(got.chartDesc) || !/see all 15 counties/i.test(got.chartDesc)) fail(`labels ${width}: chart's accessible description must say "not live grants" and point to the "See all 15 counties" table ("${got.chartDesc}")`);
    if (!got.captionIsCaption) fail(`table ${width}: the test-run label must sit outside the scrolling box and name the table (aria-labelledby)`);
    if (got.colHeaders.some((h) => h.scope !== 'col')) fail(`table ${width}: every column header needs scope="col"`);
    if (!got.rowHeaders.every(Boolean)) fail(`table ${width}: every county cell must be <th scope="row">`);
    if ([got.colHeaders[1]?.align, got.colHeaders[3]?.align, ...got.numAlign].some((a) => a !== 'right')) fail(`table ${width}: numeric columns and their headers must be right-aligned`);
    // One number per step in the markup itself (textContent, so CSS can't hide a doubled "011").
    if (JSON.stringify(got.stepNums) !== JSON.stringify(['1', '2', '3', '4'])) fail(`steps ${width}: step numbers are ${JSON.stringify(got.stepNums)}, want 1-4 once each`);
    if (!got.tabular) fail(`numbers ${width}: chart values and table figures must use tabular-nums`);
    if (!/test run/i.test(got.caption) || !/not live grants/i.test(got.caption)) fail(`labels ${width}: table caption lacks "test run" + "not live grants"`);
    const dupes = await page.evaluate(() => {
      const seen = new Map();
      for (const el of document.querySelectorAll('p, h1, h2, h3, figcaption, caption, summary, li')) {
        if (!el.getClientRects().length || el.querySelector('p, li')) continue;
        const t = el.innerText.trim().replace(/\s+/g, ' ');
        if (t.length < 25) continue;
        seen.set(t, (seen.get(t) || 0) + 1);
      }
      return [...seen].filter(([, n]) => n > 1).map(([t]) => t.slice(0, 60));
    });
    for (const d of dupes) fail(`copy ${width}: rendered twice: "${d}"`);
    sp[`text-${width}`] = { bars: got.bars.length, rows: got.rows.length, dupes };
    await ctx.close();
  }

  // 5. <details>: keyboard on, JS on; and click with JS off.
  {
    const { ctx, page } = await newPage({ width: 1440 });
    await page.goto(BASE + '/');
    for (const key of ['counties', 'method']) {
      const sum = page.locator(`[data-details="${key}"] > summary`);
      await sum.focus();
      await page.keyboard.press('Enter');
      const open1 = await page.locator(`[data-details="${key}"]`).evaluate((d) => d.open);
      await page.keyboard.press('Space');
      const open2 = await page.locator(`[data-details="${key}"]`).evaluate((d) => d.open);
      if (!open1 || open2) fail(`details "${key}": keyboard toggle failed (Enter→${open1}, Space→${open2})`);
    }
    await ctx.close();
    const nj = await newPage({ width: 390, js: false });
    await nj.page.goto(BASE + '/');
    for (const key of ['counties', 'method', 'privacy']) {
      await nj.page.locator(`[data-details="${key}"] > summary`).click();
      if (!(await nj.page.locator(`[data-details="${key}"]`).evaluate((d) => d.open))) fail(`details "${key}": does not open with JavaScript off`);
    }
    await nj.ctx.close();
  }

  // 6. Phone menu: opens, keeps focus inside, Escape closes and returns focus; links close it and move.
  {
    const { ctx, page } = await newPage({ width: 390 });
    await page.goto(BASE + '/');
    const btn = page.locator('[data-menu-open]');
    await btn.click();
    const open = await page.evaluate(() => document.querySelector('[data-menu]').open);
    let escaped = 0;
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press('Tab');
      if (!(await page.evaluate(() => !!document.activeElement?.closest('[data-menu]')))) escaped++;
    }
    await page.keyboard.press('Escape');
    await page.waitForTimeout(100);
    const afterEsc = await page.evaluate(() => ({ open: document.querySelector('[data-menu]').open, focus: document.activeElement?.hasAttribute('data-menu-open'), expanded: document.querySelector('[data-menu-open]').getAttribute('aria-expanded') }));
    await btn.click();
    await page.locator('[data-menu] a[href="/#index"]').click();
    await page.waitForTimeout(800);
    const afterLink = await page.evaluate(() => ({ open: document.querySelector('[data-menu]').open, hash: location.hash, top: document.getElementById('index').getBoundingClientRect().top }));
    await btn.click();
    await page.mouse.click(195, 820); // the dimmed backdrop below the sheet
    const afterBackdrop = await page.evaluate(() => document.querySelector('[data-menu]').open);
    sp.menu = { open, escaped, afterEsc, afterLink, afterBackdrop };
    if (!open) fail('menu: did not open');
    if (escaped) fail(`menu: focus left the open menu ${escaped} time(s) in 12 Tabs`);
    if (afterEsc.open || !afterEsc.focus || afterEsc.expanded !== 'false') fail(`menu: Escape did not close it and return focus (${JSON.stringify(afterEsc)})`);
    if (afterLink.open || afterLink.hash !== '#index' || Math.abs(afterLink.top - 68 - 16) > 30) fail(`menu: link did not close the menu and land on the section (${JSON.stringify(afterLink)})`);
    if (afterBackdrop) fail('menu: tapping the backdrop did not close it');
    await ctx.close();
  }

  // 7. "Read the method and all 15 counties" lands on the details group; with JS it opens both, at every width.
  for (const [width, js] of [[1440, true], [390, true], [390, false]]) {
    const { ctx, page } = await newPage({ width, js, reducedMotion: 'reduce' });
    await page.goto(BASE + '/');
    await page.locator('[data-open-details]').click();
    await page.waitForTimeout(300);
    const r = await page.evaluate(() => ({
      hash: location.hash,
      method: document.querySelector('[data-details="method"]').open,
      counties: document.querySelector('[data-details="counties"]').open,
      privacy: document.querySelector('[data-details="privacy"]').open,
      top: document.getElementById('index-details').getBoundingClientRect().top,
      header: document.querySelector('header').getBoundingClientRect().bottom,
      vh: innerHeight,
    }));
    sp[`methodLink-${width}-${js ? 'js' : 'nojs'}`] = r;
    if (r.hash !== '#index-details' || r.top < r.header - 1 || r.top > r.vh) fail(`method link ${width} ${js ? 'JS' : 'no-JS'}: did not land on the details (${JSON.stringify(r)})`);
    if (js && !r.method) fail(`method link ${width}: "How the score works" not opened`);
    if (js && !r.counties) fail(`method link ${width}: "See all 15 counties" not opened`);
    if (r.privacy) fail(`method link ${width}: also opened the footer's Privacy section`);
    await ctx.close();
  }

  // 8. Nav indicator follows the section; anchored headings are not hidden under the sticky header.
  {
    const { ctx, page } = await newPage({ width: 1440, reducedMotion: 'reduce' });
    await page.goto(BASE + '/');
    const seen = {};
    for (const id of ['how', 'index', 'promises']) {
      await page.evaluate((i) => document.getElementById(i).scrollIntoView(), id);
      await page.waitForTimeout(150);
      seen[id] = await page.evaluate(() => document.querySelector('.desk-nav [aria-current="true"]')?.dataset.navLink || null);
      if (seen[id] !== id) fail(`nav indicator: at #${id} the current link is ${seen[id]}`);
      const indicator = await page.evaluate(() => document.querySelector('[data-nav-indicator]')?.hasAttribute('data-active'));
      if (!indicator) fail(`nav indicator: bar not shown at #${id}`);
    }
    await page.evaluate(() => scrollTo(0, 0));
    await page.waitForTimeout(150);
    seen.top = await page.evaluate(() => document.querySelector('.desk-nav [aria-current="true"]')?.dataset.navLink || null);
    if (seen.top) fail(`nav indicator: hero should mark no section, got ${seen.top}`);
    sp.navIndicator = seen;
    for (const id of ['how', 'index', 'promises', 'waitlist']) {
      await page.goto(BASE + '/#' + id);
      await page.waitForTimeout(150);
      const r = await page.evaluate((i) => {
        const h = document.querySelector(`#${i} h2`);
        return { h: h.getBoundingClientRect().top, header: document.querySelector('header').getBoundingClientRect().bottom };
      }, id);
      if (r.h < r.header) fail(`anchor #${id}: heading is under the sticky header (${r.h} < ${r.header})`);
    }
    await ctx.close();
  }

  // 9. Waitlist outcomes, JS off and on, through the same handler the function uses.
  const { MESSAGES } = await import('../../src/lib/waitlist.ts');
  for (const mode of ['offline', 'joined', 'error']) {
    const want = { offline: 'waitlist-offline', joined: 'joined', error: 'waitlist-error' }[mode];
    // JS off: a real form POST, a 303, and CSS :target showing the message.
    {
      const { ctx, page, thirdParty } = await newPage({ width: 390, js: false, headers: { 'x-gate-waitlist-mode': mode } });
      await page.goto(BASE + '/');
      await page.fill('#wl-email', 'person@example.com');
      await Promise.all([page.waitForURL(`**/#${want}`), page.click('[data-submit]')]);
      const r = await page.evaluate((id) => ({
        shown: !!document.getElementById(id).getClientRects().length,
        others: [...document.querySelectorAll('[data-state]')].filter((e) => e.id !== id && e.getClientRects().length).length,
        form: !!document.querySelector('[data-waitlist-form]').getClientRects().length,
      }), want);
      sp[`waitlist-nojs-${mode}`] = r;
      if (!r.shown || r.others) fail(`waitlist no-JS ${mode}: #${want} not shown alone (${JSON.stringify(r)})`);
      if (mode === 'joined' ? r.form : !r.form) fail(`waitlist no-JS ${mode}: form should be ${mode === 'joined' ? 'hidden' : 'visible'}`);
      for (const u of thirdParty) fail(`waitlist no-JS ${mode}: third-party request ${u}`);
      await ctx.close();
    }
    // JS on: inline validation, then the JSON path.
    {
      const { ctx, page, thirdParty } = await newPage({ width: 1440, headers: { 'x-gate-waitlist-mode': mode } });
      await page.goto(BASE + '/');
      if (mode === 'offline') {
        await page.fill('#wl-email', 'nope');
        await page.fill('#wl-zip', '12');
        await page.click('[data-submit]');
        const inline = await page.evaluate(() => ({
          email: document.getElementById('wl-email-error').textContent,
          zip: document.getElementById('wl-zip-error').textContent,
          invalid: document.getElementById('wl-email').getAttribute('aria-invalid'),
          focus: document.activeElement?.id,
        }));
        sp.waitlistInline = inline;
        if (inline.email !== MESSAGES.email || inline.zip !== MESSAGES.zip || inline.invalid !== 'true' || inline.focus !== 'wl-email') fail(`waitlist JS: inline errors wrong (${JSON.stringify(inline)})`);
        await page.fill('#wl-zip', '');
      }
      await page.fill('#wl-email', 'person@example.com');
      await page.click('[data-submit]');
      await page.waitForFunction((s) => document.querySelector(`[data-state="${s}"]`)?.classList.contains('is-shown'), { joined: 'joined', offline: 'offline', error: 'error' }[mode]);
      const r = await page.evaluate(() => ({
        focus: document.activeElement?.dataset.state || document.activeElement?.id,
        form: !!document.querySelector('[data-waitlist-form]').getClientRects().length,
        busy: document.querySelector('[data-submit]').getAttribute('aria-busy'),
      }));
      sp[`waitlist-js-${mode}`] = r;
      const st = { joined: 'joined', offline: 'offline', error: 'error' }[mode];
      if (r.focus !== st) fail(`waitlist JS ${mode}: focus not moved to the message (${r.focus})`);
      if (mode === 'joined' ? r.form : !r.form) fail(`waitlist JS ${mode}: form visibility wrong`);
      if (r.busy) fail(`waitlist JS ${mode}: button still busy`);
      for (const u of thirdParty) fail(`waitlist JS ${mode}: third-party request ${u}`);
      await ctx.close();
    }
  }
  // Raw responses: 303 + fragment for forms, JSON for scripts, 405 for GET.
  {
    // Origin as a browser sends it; the function refuses POSTs from other origins.
    const post = (mode, body, headers) =>
      fetch(BASE + '/api/waitlist/', { method: 'POST', redirect: 'manual', headers: { 'x-gate-waitlist-mode': mode, origin: BASE, 'x-forwarded-for': visitorIp(), ...headers }, body });
    const form = { 'content-type': 'application/x-www-form-urlencoded' };
    const json = { 'content-type': 'application/json', accept: 'application/json' };
    const checks = [
      ['form offline', await post('offline', 'email=a%40b.co', form), 303, '/#waitlist-offline'],
      ['form invalid', await post('joined', 'email=nope', form), 303, '/#waitlist-error'],
      ['form joined', await post('joined', 'email=a%40b.co', form), 303, '/#joined'],
      ['json joined', await post('joined', '{"email":"a@b.co"}', json), 200, null],
      ['json invalid', await post('joined', '{"email":"x"}', json), 422, null],
      ['GET', await fetch(BASE + '/api/waitlist/'), 405, null],
    ];
    sp.api = checks.map(([n, r]) => `${n}: ${r.status} ${r.headers.get('location') || ''}`);
    for (const [n, r, status, loc] of checks) {
      if (r.status !== status || (loc && r.headers.get('location') !== loc)) fail(`waitlist API ${n}: got ${r.status} ${r.headers.get('location') || ''}, want ${status} ${loc || ''}`);
    }
  }

  // 10. axe with reduced motion and every <details> open, both themes, 390 and 1440;
  //     full-page screenshots for the PR (reduced motion so every section is drawn).
  for (const width of [390, 1440]) {
    for (const theme of THEMES) {
      const { ctx, page } = await newPage({ width, theme, reducedMotion: 'reduce' });
      await page.goto(BASE + '/');
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({ path: `${REPORT_DIR}screens/home-${width}-${theme}.png`, fullPage: true });
      await page.evaluate(() => document.querySelectorAll('details').forEach((d) => (d.open = true)));
      const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze();
      sp[`axe-reduced-open-${width}-${theme}`] = axe.violations.map((v) => `${v.impact} ${v.id} (${v.nodes.length})`);
      for (const v of axe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')) {
        fail(`axe (reduced motion, details open) ${width}-${theme}: ${v.impact} ${v.id}: ${v.help} e.g. ${v.nodes[0]?.target?.join(' ')}`);
      }
      await ctx.close();
    }
    const { ctx, page } = await newPage({ width, reducedMotion: 'reduce' });
    await page.goto(BASE + '/404.html');
    await page.screenshot({ path: `${REPORT_DIR}screens/404-${width}-light.png`, fullPage: true });
    await ctx.close();
  }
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
console.log('browser: all checks pass (axe, layout, touch, CLS, no-JS, keyboard, theme, 404, single-page checks)');
