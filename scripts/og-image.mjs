// Generates public/og.png (1200x630), the image shown when the site is shared.
// Uses only approved copy (hero eyebrow and headline from the drafts) and the
// self-hosted fonts. It deliberately shows no index numbers, so it can never
// travel without the "test run, not live grants" label.
// Usage: node scripts/og-image.mjs   (re-run if the headline or brand changes)
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';

const font = (p) => readFileSync(new URL(`../node_modules/${p}`, import.meta.url)).toString('base64');
const archivo = font('@fontsource-variable/archivo/files/archivo-latin-wght-normal.woff2');
const publicSans = font('@fontsource-variable/public-sans/files/public-sans-latin-wght-normal.woff2');

const html = `<!doctype html><html><head><style>
@font-face{font-family:A;src:url(data:font/woff2;base64,${archivo});font-weight:100 900}
@font-face{font-family:P;src:url(data:font/woff2;base64,${publicSans});font-weight:100 900}
*{margin:0;box-sizing:border-box}
body{width:1200px;height:630px;background:#F7F4EF;color:#17262B;font-family:P;padding:72px 80px;display:flex;flex-direction:column;justify-content:space-between;border-bottom:16px solid #0E5A5F}
.brand{display:flex;align-items:center;gap:16px;font-family:A;font-weight:800;font-size:34px;letter-spacing:-.01em}
.eyebrow{font-weight:600;font-size:22px;letter-spacing:.08em;text-transform:uppercase;color:#0E5A5F;margin-bottom:20px}
h1{font-family:A;font-weight:800;font-size:76px;line-height:1.02;letter-spacing:-.025em;max-width:960px}
</style></head><body>
<div class="brand"><svg width="52" height="52" viewBox="0 0 32 32"><g fill="none" stroke="#0E5A5F" stroke-width="2.5" stroke-linecap="round"><rect x="5" y="6" width="22" height="22" rx="4"/><path d="M7 19c3-2 6 2 9 0s6-2 9 0"/><path d="M16 2v6"/></g></svg>Cistern Arizona</div>
<div><p class="eyebrow">A nonprofit in formation · All 15 counties</p><h1>Every dollar, sent where Arizona needs it most.</h1></div>
</body></html>`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.setContent(html);
await page.evaluate(() => document.fonts.ready);
await page.screenshot({ path: new URL('../public/og.png', import.meta.url).pathname });
await browser.close();
console.log('wrote public/og.png (1200x630)');
