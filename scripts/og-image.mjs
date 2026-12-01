// Generates the brand assets in public/ from the design tokens (src/styles/tokens.css),
// so the icons and the share image always use the site's palette:
//   - og.png (1200x630): the wordmark "Cistern Arizona", the hero tagline (the in-formation
//     statement, so a shared link never loses it) and the hero headline, nothing else.
//     It deliberately shows no index numbers, so it can never travel without the
//     "test run, not live grants" label.
//   - favicon.svg, favicon-32.png, apple-touch-icon.png (180), icon-192.png, icon-512.png:
//     the cistern mark from Logo.astro in white on the accent blue.
//   - site.webmanifest: names the PNG icons.
// Uses only approved copy and the self-hosted fonts (no network).
// Usage: node scripts/og-image.mjs   (re-run if the palette, tagline, headline or mark changes)
import { chromium } from 'playwright';
import { readFileSync, writeFileSync } from 'node:fs';

const out = (f) => new URL(`../public/${f}`, import.meta.url).pathname;
const font = (p) => readFileSync(new URL(`../node_modules/${p}`, import.meta.url)).toString('base64');
const archivo = font('@fontsource-variable/archivo/files/archivo-latin-wght-normal.woff2');
const publicSans = font('@fontsource-variable/public-sans/files/public-sans-latin-wght-normal.woff2');

// Light-theme tokens (the first :root block).
const tokensCss = readFileSync(new URL('../src/styles/tokens.css', import.meta.url), 'utf8');
const lightBlock = tokensCss.slice(tokensCss.indexOf(':root {'), tokensCss.indexOf('}', tokensCss.indexOf(':root {')));
const token = (name) => {
  const m = lightBlock.match(new RegExp(`--${name}:\\s*(#[0-9a-f]{6})`, 'i'));
  if (!m) throw new Error(`tokens.css: --${name} not found`);
  return m[1].toUpperCase();
};
const C = { ground: token('ground'), ink: token('ink'), muted: token('muted'), primary: token('primary'), onPrimary: token('on-primary') };

// The cistern mark (same geometry as src/components/Logo.astro).
const MARK = `<rect x="5" y="6" width="22" height="22" rx="4"/><path d="M7 19c3-2 6 2 9 0s6-2 9 0"/><path d="M16 2v6"/>`;

// Icon: the mark in white on a square of the accent blue (6/32 corner, matching --radius at 32 px).
// The mark is scaled to sit inside the square with some margin.
const iconSvg = (rounded = true) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">` +
  `<rect width="32" height="32" rx="${rounded ? 6 : 0}" fill="${C.primary}"/>` +
  `<g transform="translate(5.6 5.6) scale(0.65)" fill="none" stroke="${C.onPrimary}" stroke-width="3" stroke-linecap="round">${MARK}</g></svg>`;

writeFileSync(out('favicon.svg'), iconSvg() + '\n');

const ogHtml = `<!doctype html><html><head><style>
@font-face{font-family:A;src:url(data:font/woff2;base64,${archivo});font-weight:100 900}
@font-face{font-family:P;src:url(data:font/woff2;base64,${publicSans});font-weight:100 900}
*{margin:0;box-sizing:border-box}
body{width:1200px;height:630px;background:${C.ground};color:${C.ink};font-family:P;padding:80px 88px;display:flex;flex-direction:column;justify-content:space-between}
.brand{display:flex;align-items:center;gap:18px;font-family:A;font-weight:800;font-size:40px;letter-spacing:-.01em}
.tag{font-family:P;font-weight:600;font-size:30px;color:${C.muted};margin-bottom:20px}
h1{font-family:A;font-weight:800;font-size:72px;line-height:1.05;letter-spacing:-.025em;max-width:940px}
</style></head><body>
<div class="brand"><svg width="56" height="56" viewBox="0 0 32 32"><g fill="none" stroke="${C.primary}" stroke-width="2.5" stroke-linecap="round">${MARK}</g></svg>Cistern Arizona</div>
<div><p class="tag">A nonprofit in formation for all 15 Arizona counties</p>
<h1>Every dollar will go where Arizona needs it most.</h1></div>
</body></html>`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.setContent(ogHtml);
await page.evaluate(() => document.fonts.ready);
await page.screenshot({ path: out('og.png') });
console.log('wrote public/og.png (1200x630)');

// PNG icons. Small sizes keep the rounded square; the apple-touch and manifest icons
// are full squares because iOS and Android apply their own mask.
for (const [file, size, rounded] of [
  ['favicon-32.png', 32, true],
  ['apple-touch-icon.png', 180, false],
  ['icon-192.png', 192, false],
  ['icon-512.png', 512, false],
]) {
  await page.setViewportSize({ width: size, height: size });
  const svg = iconSvg(rounded).replace('width="32" height="32" viewBox', `width="${size}" height="${size}" viewBox`);
  await page.setContent(`<!doctype html><html><body style="margin:0;background:transparent">${svg}</body></html>`);
  await page.screenshot({ path: out(file), omitBackground: true });
  console.log(`wrote public/${file} (${size}x${size})`);
}
await browser.close();

const manifest = {
  name: 'Cistern Arizona',
  short_name: 'Cistern',
  icons: [
    { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
    { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
  ],
  theme_color: C.ground,
  background_color: C.ground,
  display: 'browser',
};
writeFileSync(out('site.webmanifest'), JSON.stringify(manifest, null, 2) + '\n');
console.log('wrote public/favicon.svg and public/site.webmanifest');
