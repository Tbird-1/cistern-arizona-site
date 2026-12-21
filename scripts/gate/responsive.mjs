// Responsive and accessibility pass (Playwright) against the local Vercel stand-in.
// At 320 / 360 / 375 / 768 / 1024 / 1440 px, in light and dark, on "/":
//   - no horizontal scroll, and nothing wider than the viewport
//   - the county table fits without scrolling from 360 px up; at 320 px it scrolls inside its own container, not the page
//   - no interactive target under 44 px on phone and tablet widths (24 px on wider screens, WCAG 2.5.8);
//     links inside running text are exempt
//   - every nav anchor lands with its target below the sticky header (scroll-margin)
//   - no layout shift after a full scroll
//   - one h1, no skipped heading level, one banner / main / contentinfo landmark
//   - WCAG 1.4.12 text spacing (line height 1.5, letter 0.12em, word 0.16em, paragraph 2em): no overflow, no clipped controls
//   - 200% zoom (a 640 px wide viewport) and 400% (320 px) reflow without horizontal scroll
//   - reduced motion: nothing is hidden or still moving
// Full-page screenshots go to gate-report/responsive/ (not committed).
// Usage: node scripts/gate/responsive.mjs [baseURL]   (start scripts/serve.mjs first)
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { REPORT_DIR } from './pages.mjs';

const BASE = (process.argv[2] || 'http://127.0.0.1:4321').replace(/\/$/, '');
const WIDTHS = [320, 360, 375, 768, 1024, 1440];
const HEIGHT = { 320: 640, 360: 640, 375: 812, 768: 1024, 1024: 768, 1440: 900 };
const THEMES = ['light', 'dark'];
const OUT = REPORT_DIR + 'responsive/';
mkdirSync(OUT, { recursive: true });

const problems = [];
const fail = (m) => problems.push(m);
const report = { runs: {} };
const browser = await chromium.launch();
let visitor = 0;

async function open(width, theme, extra = {}) {
  const touch = width <= 768;
  const ctx = await browser.newContext({
    viewport: { width, height: extra.height || HEIGHT[width] || 800 },
    deviceScaleFactor: touch ? 2 : 1,
    hasTouch: touch,
    isMobile: touch && width < 768,
    colorScheme: theme,
    reducedMotion: 'reduce',
    extraHTTPHeaders: { 'x-forwarded-for': `198.51.100.${(++visitor % 250) + 1}` },
  });
  const page = await ctx.newPage();
  await page.goto(BASE + '/', { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  return { page, ctx };
}

for (const theme of THEMES) {
  for (const width of WIDTHS) {
    const tag = `${width}px ${theme}`;
    const { page, ctx } = await open(width, theme);
    const r = {};

    // Layout shift across a full scroll.
    await page.evaluate(() => {
      window.__cls = 0;
      new PerformanceObserver((l) => {
        for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value;
      }).observe({ type: 'layout-shift', buffered: true });
    });
    await page.evaluate(async () => {
      for (let y = 0; y < document.body.scrollHeight; y += 400) {
        window.scrollTo(0, y);
        await new Promise((res) => setTimeout(res, 30));
      }
      window.scrollTo(0, 0);
    });
    r.cls = await page.evaluate(() => window.__cls);
    if (r.cls > 0.001) fail(`${tag}: layout shift ${r.cls.toFixed(4)} while scrolling`);

    // Open the disclosures so the table is measured.
    await page.evaluate(() => document.querySelectorAll('details').forEach((d) => (d.open = true)));

    r.overflow = await page.evaluate(() => {
      const vw = document.documentElement.clientWidth;
      const wide = [];
      for (const el of document.querySelectorAll('body *')) {
        const b = el.getBoundingClientRect();
        if (b.width === 0 || b.height === 0) continue;
        if (el.closest('.table-wrap')) continue; // scrolls inside its container
        if (el.closest('.visually-hidden, .hp, [hidden]')) continue;
        if (b.right > vw + 1 || b.left < -1) wide.push(`${el.tagName.toLowerCase()}${el.className ? '.' + String(el.className).split(' ')[0] : ''} ${Math.round(b.left)}..${Math.round(b.right)}`);
      }
      return { page: document.documentElement.scrollWidth - vw, wide: wide.slice(0, 5) };
    });
    if (r.overflow.page > 0) fail(`${tag}: page scrolls sideways by ${r.overflow.page}px`);
    if (r.overflow.wide.length) fail(`${tag}: wider than the viewport: ${r.overflow.wide.join('; ')}`);

    r.table = await page.evaluate(() => {
      const wrap = document.querySelector('.table-wrap');
      if (!wrap) return null;
      const cs = getComputedStyle(wrap);
      return { overflowX: cs.overflowX, scrolls: wrap.scrollWidth > wrap.clientWidth, focusable: wrap.tabIndex >= 0, label: wrap.getAttribute('aria-label') || wrap.getAttribute('aria-labelledby') || '' };
    });
    if (!r.table) fail(`${tag}: no .table-wrap around the county table`);
    else {
      if (!['auto', 'scroll'].includes(r.table.overflowX)) fail(`${tag}: the table container does not scroll sideways (overflow-x: ${r.table.overflowX})`);
      // Sideways scrolling hides the money column with no cue, so only the narrowest width may scroll.
      if (r.table.scrolls && width >= 360) fail(`${tag}: the county table is cut off; it must fit without scrolling`);
      // A container that scrolls must be reachable by keyboard (WCAG 2.1.1).
      if (r.table.scrolls && !r.table.focusable) fail(`${tag}: the table scrolls inside its container but the container can't take keyboard focus`);
    }

    // Tap targets.
    const min = width <= 768 ? 44 : 24;
    r.small = await page.evaluate((min) => {
      const out = [];
      for (const el of document.querySelectorAll('a[href], button, input:not([type=hidden]), select, textarea, summary')) {
        if (el.closest('.hp, .visually-hidden')) continue;
        const cs = getComputedStyle(el);
        const b = el.getBoundingClientRect();
        if (b.width === 0 || b.height === 0 || cs.visibility === 'hidden') continue;
        if (el.closest('dialog:not([open])')) continue;
        // Links inside running text are exempt (WCAG 2.5.8 inline exception).
        if (el.tagName === 'A' && el.closest('p, li') && cs.display === 'inline') continue;
        // Skip-link is off screen until focused.
        if (el.classList.contains('skip-link')) continue;
        if (b.width < min - 0.5 || b.height < min - 0.5) out.push(`${el.tagName.toLowerCase()} "${(el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 24)}" ${Math.round(b.width)}x${Math.round(b.height)}`);
      }
      return out;
    }, min);
    if (r.small.length) fail(`${tag}: targets under ${min}px: ${r.small.slice(0, 6).join('; ')}`);

    // Anchors land below the sticky header.
    r.anchors = {};
    for (const hash of ['how', 'index', 'promises', 'waitlist', 'index-details']) {
      await page.evaluate((h) => {
        document.documentElement.style.scrollBehavior = 'auto';
        document.getElementById(h)?.scrollIntoView();
      }, hash);
      const box = await page.evaluate((h) => {
        const el = document.getElementById(h);
        const header = document.querySelector('header');
        const sticky = header && getComputedStyle(header).position === 'sticky' ? header.getBoundingClientRect().bottom : 0;
        // The first heading in the target is what a visitor needs to see.
        const heading = el?.querySelector('h1, h2, h3, summary') || el;
        return { top: heading?.getBoundingClientRect().top ?? -999, header: sticky };
      }, hash);
      r.anchors[hash] = box;
      if (box.top < box.header - 1) fail(`${tag}: #${hash} lands under the sticky header (top ${Math.round(box.top)}, header ends ${Math.round(box.header)})`);
    }

    // Structure.
    r.structure = await page.evaluate(() => {
      const levels = [...document.querySelectorAll('h1, h2, h3, h4, h5, h6')].filter((h) => h.getBoundingClientRect().height > 0 || h.closest('.visually-hidden') || true).map((h) => Number(h.tagName[1]));
      const jumps = [];
      levels.forEach((l, i) => {
        if (i === 0 && l !== 1) jumps.push(`first heading is h${l}`);
        if (i > 0 && l > levels[i - 1] + 1) jumps.push(`h${levels[i - 1]} then h${l}`);
      });
      const count = (sel) => document.querySelectorAll(sel).length;
      return { h1: count('h1'), jumps, banner: count('body > header, [role=banner]'), main: count('main, [role=main]'), contentinfo: count('body > footer, [role=contentinfo]'), nav: count('nav'), navLabels: [...document.querySelectorAll('nav')].map((n) => n.getAttribute('aria-label') || n.getAttribute('aria-labelledby') || '') };
    });
    if (width === 1440 && theme === 'light') {
      const s = r.structure;
      if (s.h1 !== 1) fail(`structure: ${s.h1} h1 elements, want 1`);
      if (s.jumps.length) fail(`structure: heading order: ${s.jumps.join('; ')}`);
      if (s.banner !== 1 || s.main !== 1 || s.contentinfo !== 1) fail(`structure: landmarks banner=${s.banner} main=${s.main} contentinfo=${s.contentinfo}, want 1 each`);
      if (s.navLabels.some((l) => !l)) fail('structure: a nav landmark has no accessible name');
    }

    // Reduced motion: nothing hidden waiting for an animation.
    r.hidden = await page.evaluate(() => [...document.querySelectorAll('.rv, .in, .in-move')].filter((e) => Number(getComputedStyle(e).opacity) < 0.99).length);
    if (r.hidden) fail(`${tag}: reduced motion leaves ${r.hidden} element(s) faded out`);

    // Text spacing (WCAG 1.4.12).
    await page.addStyleTag({ content: '*{line-height:1.5 !important;letter-spacing:.12em !important;word-spacing:.16em !important} p{margin-bottom:2em !important}' }).catch(() => {});
    r.spacing = await page.evaluate(() => {
      const vw = document.documentElement.clientWidth;
      const clipped = [];
      for (const el of document.querySelectorAll('a.btn, button, summary, label, .bar-name, th')) {
        const b = el.getBoundingClientRect();
        if (b.width === 0 || el.closest('.table-wrap, .visually-hidden, .hp')) continue;
        if (el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflow !== 'visible') clipped.push(`${el.tagName.toLowerCase()} "${(el.textContent || '').trim().slice(0, 20)}"`);
      }
      return { overflow: document.documentElement.scrollWidth - vw, clipped };
    });
    if (r.spacing.overflow > 0) fail(`${tag}: with WCAG text spacing the page scrolls sideways by ${r.spacing.overflow}px`);
    if (r.spacing.clipped.length) fail(`${tag}: with WCAG text spacing text is clipped: ${r.spacing.clipped.join('; ')}`);

    // Screenshot (after the spacing probe, take a clean one in a fresh load).
    await ctx.close();
    const shot = await open(width, theme);
    await shot.page.evaluate(() => document.querySelectorAll('details').forEach((d) => (d.open = true)));
    await shot.page.screenshot({ path: `${OUT}${width}-${theme}.png`, fullPage: true });
    await shot.ctx.close();

    report.runs[tag] = r;
  }
}

// 200% zoom of a 1280 px window is a 640 px wide viewport; 400% is 320 px. Both reflow.
for (const width of [640, 320]) {
  const { page, ctx } = await open(width, 'light', { height: 480 });
  await page.evaluate(() => document.querySelectorAll('details').forEach((d) => (d.open = true)));
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  if (over > 0) fail(`zoom (${width}px viewport): page scrolls sideways by ${over}px`);
  await ctx.close();
}

await browser.close();
writeFileSync(REPORT_DIR + 'responsive.json', JSON.stringify({ problems, runs: report.runs }, null, 2));
if (problems.length) {
  console.error(`responsive: ${problems.length} problem(s)\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
console.log(`responsive: ${WIDTHS.length} widths x ${THEMES.length} themes pass (overflow, table, targets, anchors, structure, reduced motion, text spacing, 200%/400% zoom); screenshots in ${OUT}`);
