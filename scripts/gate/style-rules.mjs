// Source rules for the Stage 3 design system (CLAUDE.md, owner decision D10):
//  1. Every color comes from a token: no hex, rgb(), hsl() (or similar) literals in
//     src/ outside src/styles/tokens.css, and SVG paint is currentColor, none or a token
//     (transparent and the forced-colors system colors are fine).
//  2. No shadows (box-shadow / text-shadow other than `none`), gradients, glows or blurs.
//  3. One corner radius: every border-radius is var(--radius) or 0.
//  4. Font sizes come from the type scale (var(--step-*)), not ad-hoc values.
// Usage: node scripts/gate/style-rules.mjs   (exit 1 on any failure)
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = new URL('../../', import.meta.url).pathname;
const SRC = join(ROOT, 'src');
const SKIP = new Set(['src/styles/tokens.css', 'src/styles/fonts.css']);

function walk(dir) {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

// Only the styling parts of a file: <style> blocks and style="" attributes in .astro,
// the whole file for .css, and SVG paint attributes anywhere in markup.
function styleText(file, text) {
  if (file.endsWith('.css')) return text;
  if (!file.endsWith('.astro')) return '';
  const parts = [...text.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]);
  parts.push(...[...text.matchAll(/\sstyle=(?:"([^"]*)"|\{`([^`]*)`\})/g)].map((m) => m[1] || m[2]));
  return parts.join('\n');
}

const problems = [];
const files = walk(SRC).filter((f) => /\.(astro|css|ts)$/.test(f) && !SKIP.has(relative(ROOT, f)));

for (const file of files) {
  const rel = relative(ROOT, file);
  const text = readFileSync(file, 'utf8');
  const css = styleText(file, text);
  const lines = (s) => s.split('\n');

  // 1. Color literals (CSS and SVG paint attributes in markup).
  const svgPaint = [...text.matchAll(/\s(fill|stroke|stop-color|color)="([^"]+)"/g)]
    .map((m) => m[2])
    .filter((v) => !/^(none|currentColor|transparent)$/i.test(v) && !v.startsWith('var('));
  for (const v of svgPaint) problems.push(`${rel}: SVG paint "${v}" (use currentColor or a token)`);
  for (const line of lines(css)) {
    const l = line.replace(/\/\*.*?\*\//g, '');
    if (/#[0-9a-f]{3,8}\b/i.test(l) || /\b(rgba?|hsla?|oklch|oklab|lab|lch|hwb)\(/i.test(l)) {
      problems.push(`${rel}: color literal: ${l.trim()}`);
    }
    if (/\b(box-shadow|text-shadow)\s*:(?!\s*none\b)/i.test(l)) problems.push(`${rel}: shadow: ${l.trim()}`);
    if (/gradient\(|backdrop-filter|filter\s*:(?!\s*none\b)/i.test(l)) problems.push(`${rel}: gradient, glow or blur: ${l.trim()}`);
    const radius = l.match(/border(?:-[a-z]+)*-radius\s*:\s*([^;]+)/i);
    if (radius && !/^(var\(--radius\)|0)$/.test(radius[1].trim())) problems.push(`${rel}: radius other than var(--radius) or 0: ${l.trim()}`);
    const size = l.match(/font-size\s*:\s*([^;]+)/i);
    if (size && !/^(var\(--step-(?:-1|[0-5])\)|inherit|100%)$/.test(size[1].trim())) problems.push(`${rel}: font size outside the type scale: ${l.trim()}`);
  }
}

if (problems.length) {
  console.error(`style-rules: ${problems.length} problem(s)\n- ` + problems.join('\n- '));
  process.exit(1);
}
console.log(`style-rules: ${files.length} source files use token colors, the type scale and one radius; no shadows, gradients or blurs`);
