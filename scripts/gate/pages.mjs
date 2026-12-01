// Shared helpers for the gate scripts.
import { readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

export const STATIC_DIR = new URL('../../.vercel/output/static/', import.meta.url).pathname;
export const REPORT_DIR = new URL('../../gate-report/', import.meta.url).pathname;

/** Every built HTML page as { file, path } where path is the URL path (e.g. "/index/"). */
export function builtPages() {
  const out = [];
  (function walk(dir) {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) walk(p);
      else if (name.endsWith('.html')) {
        const rel = '/' + relative(STATIC_DIR, p).split('\\').join('/');
        const path = rel.endsWith('/index.html') ? rel.slice(0, -'index.html'.length) : rel;
        out.push({ file: p, path });
      }
    }
  })(STATIC_DIR);
  return out.sort((a, b) => a.path.localeCompare(b.path));
}

/** Strip tags, scripts and styles to approximate visible text. */
export function visibleText(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ')
    .trim();
}
