// Prints @font-face fallback overrides (size-adjust, ascent/descent/line-gap)
// that make Arial occupy the same space as each web font, so swapping fonts
// causes no layout shift. Vertical metrics come straight from the Fontsource
// WOFF2 files (Node's built-in Brotli, no font library). size-adjust is
// measured in Chromium on real site copy at the weight each font is used,
// because a variable font's xAvgCharWidth averages every glyph in the file.
// Usage: node scripts/font-metrics.mjs   (paste the output into src/styles/fonts.css)
import { readFileSync } from 'node:fs';
import { brotliDecompressSync } from 'node:zlib';
import { chromium } from 'playwright';

// [fallback family, woff2, weight used on the site, Arial weight it falls back to]
const FONTS = [
  ['Archivo Fallback', 'node_modules/@fontsource-variable/archivo/files/archivo-latin-wght-normal.woff2', 800, 700],
  ['Public Sans Fallback', 'node_modules/@fontsource-variable/public-sans/files/public-sans-latin-wght-normal.woff2', 400, 400],
];
const SAMPLE =
  'Cistern Arizona is one giving fund for the whole state. We measure need with a published formula, ' +
  'use AI to watch the news for new needs, and people approve every grant. Every dollar, sent where Arizona needs it most.';

async function measureSizeAdjust() {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const faces = FONTS.map(([, file], i) =>
    `@font-face{font-family:W${i};src:url(data:font/woff2;base64,${readFileSync(file).toString('base64')})}`).join('');
  const spans = FONTS.map(([, , w, aw], i) =>
    `<span id=w${i} style="font:${w} 100px W${i}">${SAMPLE}</span><br><span id=a${i} style="font:${aw} 100px Arial">${SAMPLE}</span><br>`).join('');
  await page.setContent(`<style>${faces}span{white-space:nowrap}</style>${spans}`);
  await page.evaluate(() => document.fonts.ready);
  const ratios = await page.evaluate((n) => Array.from({ length: n }, (_, i) =>
    document.getElementById('w' + i).getBoundingClientRect().width / document.getElementById('a' + i).getBoundingClientRect().width), FONTS.length);
  await browser.close();
  return ratios;
}

const TAGS = ['cmap', 'head', 'hhea', 'hmtx', 'maxp', 'name', 'OS/2', 'post', 'cvt ', 'fpgm', 'glyf', 'loca', 'prep', 'CFF ', 'VORG', 'EBDT', 'EBLC', 'gasp', 'hdmx', 'kern', 'LTSH', 'PCLT', 'VDMX', 'vhea', 'vmtx', 'BASE', 'GDEF', 'GPOS', 'GSUB', 'EBSC', 'JSTF', 'MATH', 'CBDT', 'CBLC', 'COLR', 'CPAL', 'SVG ', 'sbix', 'acnt', 'avar', 'bdat', 'bloc', 'bsln', 'cvar', 'fdsc', 'feat', 'fmtx', 'fvar', 'gvar', 'hsty', 'just', 'lcar', 'mort', 'morx', 'opbd', 'prop', 'trak', 'Zapf', 'Silf', 'Glat', 'Gloc', 'Feat', 'Sill'];

function base128(buf, o) {
  let v = 0;
  for (let i = 0; i < 5; i++) {
    const b = buf[o.p++];
    v = (v << 7) | (b & 0x7f);
    if (!(b & 0x80)) return v >>> 0;
  }
  throw new Error('bad UIntBase128');
}

function tables(file) {
  const buf = readFileSync(file);
  if (buf.toString('latin1', 0, 4) !== 'wOF2') throw new Error(`${file} is not WOFF2`);
  const numTables = buf.readUInt16BE(12);
  const o = { p: 48 };
  const dir = [];
  for (let i = 0; i < numTables; i++) {
    const flags = buf[o.p++];
    const tag = (flags & 0x3f) === 0x3f ? buf.toString('latin1', o.p, (o.p += 4)) : TAGS[flags & 0x3f];
    const version = flags >> 6;
    const origLength = base128(buf, o);
    const transformed = (tag === 'glyf' || tag === 'loca') ? version !== 3 : version !== 0;
    const length = transformed ? base128(buf, o) : origLength;
    dir.push({ tag, length });
  }
  const data = brotliDecompressSync(buf.subarray(o.p));
  const out = {};
  let at = 0;
  for (const t of dir) {
    out[t.tag] = data.subarray(at, at + t.length);
    at += t.length;
  }
  return out;
}

const pct = (n) => `${(n * 100).toFixed(2)}%`;
const adjusts = await measureSizeAdjust();
for (const [i, [family, file]] of FONTS.entries()) {
  const t = tables(file);
  const unitsPerEm = t.head.readUInt16BE(18);
  const os2 = t['OS/2'];
  const useTypo = (os2.readUInt16BE(62) & (1 << 7)) !== 0;
  const asc = useTypo ? os2.readInt16BE(68) : t.hhea.readInt16BE(4);
  const desc = useTypo ? os2.readInt16BE(70) : t.hhea.readInt16BE(6);
  const gap = useTypo ? os2.readInt16BE(72) : t.hhea.readInt16BE(8);
  const sizeAdjust = adjusts[i];
  console.log(`@font-face {
  font-family: '${family}';
  src: local('Arial'), local('ArialMT'), local('Arimo'), local('Liberation Sans');
  size-adjust: ${pct(sizeAdjust)};
  ascent-override: ${pct(asc / unitsPerEm / sizeAdjust)};
  descent-override: ${pct(Math.abs(desc) / unitsPerEm / sizeAdjust)};
  line-gap-override: ${pct(gap / unitsPerEm / sizeAdjust)};
}`);
}
