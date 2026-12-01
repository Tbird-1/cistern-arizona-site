// Security gate (Stage 4) against the local Vercel stand-in (scripts/serve.mjs).
//  1. Build output: .vercel/output/config.json starts with a catch-all route that sets
//     exactly the vercel.json headers (written by scripts/security-headers.mjs), so the
//     headers are served even if Vercel did not merge vercel.json into the build output.
//  2. HTTP: every kind of response (pages, the 404, a redirect, assets, the theme
//     script, the waitlist function's answers) carries each required header with the
//     exact value below. The expected values are written here, not read from
//     vercel.json, so weakening vercel.json fails the gate. The waitlist's refusals
//     (403 other origin or no Origin, 415, 413, 400 unknown field, 429 with Retry-After
//     after RATE_LIMIT.limit POSTs from one visitor) are among them, so the function's
//     checks are proven through the server too, not only in the unit test.
//  3. Browser, with the CSP enforced (serve.mjs sends it): on / and /404.html at 390 and
//     1440 px in both themes, zero CSP violations (console messages and
//     securitypolicyviolation events) and no console errors, while the theme toggle,
//     phone menu, <details>, nav indicator and waitlist script are exercised and must work.
// Usage: node scripts/gate/security.mjs [baseURL]   (start scripts/serve.mjs first)
import { chromium } from 'playwright';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { REPORT_DIR } from './pages.mjs';
import { securityHeaders, ROUTE_SRC } from '../security-headers.mjs';
import { RATE_LIMIT, MAX_BODY } from '../../src/lib/waitlist.ts';

let visitor = 0;
const visitorIp = () => `203.0.113.${(++visitor % 250) + 1}`;

const BASE = (process.argv[2] || 'http://127.0.0.1:4321').replace(/\/$/, '');
const problems = [];
const fail = (m) => problems.push(m);
const report = { config: null, http: {}, browser: {} };

const REQUIRED = {
  'content-security-policy':
    "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; manifest-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'self'; object-src 'none'; upgrade-insecure-requests",
  'strict-transport-security': 'max-age=63072000; includeSubDomains; preload',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'cross-origin-opener-policy': 'same-origin',
  'cross-origin-resource-policy': 'same-origin',
  'x-frame-options': 'DENY',
};
// Permissions-Policy must deny at least these features (each as "feature=()").
const DENIED_FEATURES = ['camera', 'microphone', 'geolocation', 'payment', 'usb', 'serial', 'bluetooth', 'hid', 'midi', 'magnetometer', 'gyroscope', 'accelerometer', 'display-capture', 'browsing-topics'];
// Playwright's Chromium build ships without the Topics API, so it reports this one
// valid Chrome feature as unrecognized. Any other Permissions-Policy warning fails.
const CHROMIUM_UNKNOWN_FEATURES = new Set(['browsing-topics']);

// ---- 1. Build output config ----
{
  const config = JSON.parse(readFileSync(new URL('../../.vercel/output/config.json', import.meta.url), 'utf8'));
  const first = config.routes?.[0];
  const want = securityHeaders();
  const ok = first?.src === ROUTE_SRC && first.continue === true && JSON.stringify(first.headers) === JSON.stringify(want);
  report.config = { firstRoute: first?.src, headers: Object.keys(first?.headers || {}) };
  if (!ok) fail(`.vercel/output/config.json: first route must be { src: "${ROUTE_SRC}", headers: <vercel.json headers>, continue: true }`);
}

// ---- 2. HTTP headers on every kind of response ----
function checkHeaders(label, res) {
  const got = {};
  for (const [k, v] of Object.entries(REQUIRED)) {
    got[k] = res.headers.get(k);
    if (got[k] !== v) fail(`${label}: ${k} is ${JSON.stringify(got[k])}, want ${JSON.stringify(v)}`);
  }
  const pp = res.headers.get('permissions-policy') || '';
  const directives = new Set(pp.split(',').map((s) => s.trim()));
  for (const f of DENIED_FEATURES) if (!directives.has(`${f}=()`)) fail(`${label}: Permissions-Policy does not deny ${f}`);
  report.http[label] = res.status;
}
{
  const home = readFileSync(new URL('../../.vercel/output/static/index.html', import.meta.url), 'utf8');
  const css = home.match(/href="(\/_astro\/[^"]+\.css)"/)?.[1];
  const js = home.match(/<script type="module" src="(\/_astro\/[^"]+\.js)"/)?.[1];
  // The theme pre-paint script: the first script in <head>, a classic (render-blocking) one.
  const head = home.slice(0, home.indexOf('</head>'));
  const themeTag = head.match(/<script\b[^>]*>/)?.[0] || '';
  const themeJs = themeTag.match(/src="([^"]+)"/)?.[1];
  if (!themeJs || /type=|async|defer/.test(themeTag)) fail(`index.html: the first <head> script must be the classic, blocking theme script (got ${themeTag || 'none'})`);
  const get = (p, init) => fetch(BASE + p, { redirect: 'manual', ...init });
  // Each request is its own visitor (X-Forwarded-For, as Vercel sets it) with the
  // site's own Origin, unless a case overrides them. 203.0.113.0/24 is a documentation range.
  const waitlist = (mode, body, headers) =>
    get('/api/waitlist/', { method: 'POST', headers: { 'x-gate-waitlist-mode': mode, origin: BASE, 'x-forwarded-for': visitorIp(), ...headers }, body });
  const form = { 'content-type': 'application/x-www-form-urlencoded' };
  const json = { 'content-type': 'application/json', accept: 'application/json' };
  // One visitor sends RATE_LIMIT.limit + 1 POSTs; only the last must be refused.
  const flood = [];
  const floodIp = visitorIp();
  for (let i = 0; i <= RATE_LIMIT.limit; i++) flood.push(await waitlist('offline', '{"email":"a@b.co"}', { ...json, 'x-forwarded-for': floodIp }));
  const limited = flood.pop();
  for (const [i, r] of flood.entries()) if (r.status !== 503) fail(`rate limit: request ${i + 1} from one visitor got ${r.status}, want 503`);
  const retryAfter = Number(limited.headers.get('retry-after'));
  if (!(Number.isInteger(retryAfter) && retryAfter > 0 && retryAfter <= RATE_LIMIT.windowMs / 1000)) fail(`rate limit: 429 without a valid Retry-After (${limited.headers.get('retry-after')})`);
  const cases = [
    ['GET /', await get('/'), 200],
    ['GET /404.html', await get('/404.html'), 200],
    ['GET /no-such-page/ (404)', await get('/no-such-page/'), 404],
    ['GET /index (308 redirect)', await get('/index'), 308],
    [`GET ${themeJs}`, await get(themeJs), 200],
    ['GET /site.webmanifest', await get('/site.webmanifest'), 200],
    [`GET ${css}`, await get(css), 200],
    [`GET ${js}`, await get(js), 200],
    ['POST /api/waitlist/ form (303)', await waitlist('offline', 'email=a%40b.co', form), 303],
    ['POST /api/waitlist/ JSON joined', await waitlist('joined', '{"email":"a@b.co"}', json), 200],
    ['POST /api/waitlist/ JSON invalid', await waitlist('joined', '{"email":"x"}', json), 422],
    ['GET /api/waitlist/ (405)', await get('/api/waitlist/'), 405],
    ['POST /api/waitlist/ from another origin (403)', await waitlist('joined', '{"email":"a@b.co"}', { ...json, origin: 'https://evil.example' }), 403],
    ['POST /api/waitlist/ form from another origin (403)', await waitlist('joined', 'email=a%40b.co', { ...form, origin: 'https://evil.example' }), 403],
    ['POST /api/waitlist/ with no Origin (403)', await waitlist('joined', '{"email":"a@b.co"}', { ...json, origin: '' }), 403],
    ['POST /api/waitlist/ text/plain (415)', await waitlist('joined', 'email=a@b.co', { 'content-type': 'text/plain', accept: 'application/json' }), 415],
    ['POST /api/waitlist/ oversized (413)', await waitlist('joined', JSON.stringify({ email: 'a@b.co', name: 'x'.repeat(MAX_BODY) }), json), 413],
    ['POST /api/waitlist/ unknown field (400)', await waitlist('joined', '{"email":"a@b.co","admin":"1"}', json), 400],
    ['POST /api/waitlist/ rate limited (429)', limited, 429],
  ];
  if (!css || !js) fail('could not find a built stylesheet and script in index.html');
  for (const [label, res, status] of cases) {
    if (res.status !== status) fail(`${label}: HTTP ${res.status}, want ${status}`);
    checkHeaders(label, res);
  }
  const themeRes = await get(themeJs);
  if (!/javascript/.test(themeRes.headers.get('content-type') || '')) fail(`${themeJs}: not served as JavaScript (nosniff would block it)`);
  if (!(await themeRes.text()).includes('__applyTheme')) fail(`${themeJs}: does not define window.__applyTheme`);
}

// ---- 3. Browser with the CSP enforced ----
const browser = await chromium.launch();
for (const path of ['/', '/404.html']) {
  for (const width of [390, 1440]) {
    for (const theme of ['light', 'dark']) {
      const key = `${path} ${width}-${theme}`;
      const phone = width < 600;
      const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, colorScheme: theme, isMobile: phone, hasTouch: phone, deviceScaleFactor: phone ? 2 : 1, extraHTTPHeaders: { 'x-forwarded-for': visitorIp() } });
      const page = await ctx.newPage();
      const messages = [];
      page.on('console', (m) => messages.push({ type: m.type(), text: m.text(), url: m.location()?.url || '' }));
      page.on('pageerror', (e) => messages.push({ type: 'pageerror', text: e.message }));
      await page.addInitScript(() => {
        window.__cspViolations = [];
        document.addEventListener('securitypolicyviolation', (e) => window.__cspViolations.push(`${e.effectiveDirective} ${e.blockedURI || ''} ${e.sourceFile || ''}:${e.lineNumber || ''}`));
      });
      const res = await page.goto(BASE + path, { waitUntil: 'networkidle' });
      const r = { csp: (await res.allHeaders())['content-security-policy'] === REQUIRED['content-security-policy'], works: {} };
      if (!r.csp) fail(`${key}: page was not served with the required CSP, so this run proves nothing`);

      // Theme script ran before paint; the phone menu opens; the toggle works (on
      // phones it lives in the menu).
      r.works.js = await page.evaluate(() => document.documentElement.classList.contains('js') && typeof window.__applyTheme === 'function');
      if (phone) {
        await page.locator('[data-menu-open]').click();
        r.works.menuOpen = await page.evaluate(() => document.querySelector('[data-menu]')?.open === true);
      }
      const toggle = page.locator('[data-theme-toggle] >> visible=true').first();
      const before = await toggle.getAttribute('aria-pressed');
      await toggle.click();
      await page.waitForTimeout(400);
      const after = await toggle.getAttribute('aria-pressed');
      r.works.toggle = before !== after && (await page.evaluate(() => localStorage.getItem('theme'))) === (after === 'true' ? 'dark' : 'light');

      if (phone) {
        await page.keyboard.press('Escape');
        await page.waitForTimeout(150);
        r.works.menuClosed = await page.evaluate(() => document.querySelector('[data-menu]')?.open === false);
      }

      if (path === '/') {
        await page.locator('[data-details="counties"] > summary').click();
        r.works.details = await page.evaluate(() => document.querySelector('[data-details="counties"]').open);
        if (!phone) {
          await page.evaluate(() => document.getElementById('promises').scrollIntoView());
          await page.waitForTimeout(300);
          r.works.navIndicator = (await page.evaluate(() => document.querySelector('.desk-nav [aria-current="true"]')?.dataset.navLink)) === 'promises';
        }
        await page.locator('#waitlist').scrollIntoViewIfNeeded();
        await page.fill('#wl-email', 'nope');
        await page.click('[data-submit]');
        r.works.waitlistInline = (await page.textContent('#wl-email-error'))?.trim().length > 0;
        await page.fill('#wl-email', 'person@example.com');
        await page.click('[data-submit]');
        r.works.waitlistSubmit = await page
          .waitForFunction(() => document.querySelector('[data-state="offline"]')?.classList.contains('is-shown'), null, { timeout: 3000 })
          .then(() => true, () => false);
      }

      const violations = await page.evaluate(() => window.__cspViolations);
      const cspConsole = messages.filter((m) => /content security policy|refused to (load|execute|apply|connect|frame)/i.test(m.text));
      const ppWarnings = messages.filter((m) => /permissions-policy/i.test(m.text) && ![...CHROMIUM_UNKNOWN_FEATURES].some((f) => m.text.includes(`'${f}'`)));
      // The one expected error: the waitlist's "not connected yet" answer is an HTTP 503,
      // which Chromium logs as a failed resource load.
      const expected503 = (m) => /status of 503/.test(m.text) && new URL(m.url || BASE).pathname === '/api/waitlist/';
      const errors = messages.filter((m) => (m.type === 'error' || m.type === 'pageerror') && !expected503(m));
      r.violations = violations;
      r.console = messages.map((m) => `${m.type}: ${m.text}`);
      report.browser[key] = r;
      for (const v of violations) fail(`${key}: CSP violation: ${v}`);
      for (const m of cspConsole) fail(`${key}: CSP console message: ${m.text}`);
      for (const m of ppWarnings) fail(`${key}: Permissions-Policy console message: ${m.text}`);
      for (const m of errors) if (!cspConsole.includes(m)) fail(`${key}: console ${m.type}: ${m.text}`);
      for (const [what, ok] of Object.entries(r.works)) if (!ok) fail(`${key}: ${what} did not work with the CSP enforced`);
      await ctx.close();
    }
  }
}
await browser.close();

mkdirSync(REPORT_DIR, { recursive: true });
writeFileSync(REPORT_DIR + 'security.json', JSON.stringify(report, null, 2));
if (problems.length) {
  console.error(`security: ${problems.length} problem(s)\n- ` + problems.join('\n- '));
  process.exit(1);
}
console.log(`security: config.json carries the headers; ${Object.keys(report.http).length} response kinds have every required header; ${Object.keys(report.browser).length} browser runs with the CSP enforced: 0 violations, scripts working`);
