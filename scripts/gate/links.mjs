// Internal link check on the built site: every href/src/action that points inside the
// site resolves to a built file (or the waitlist function), and every #fragment exists
// on its target page. External links aren't crawled (the site has none by design).
// Usage: node scripts/gate/links.mjs   (after a build; exit 1 on any broken link)
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { builtPages, STATIC_DIR } from './pages.mjs';

const FUNCTIONS = new Set(['/api/waitlist/']);
const pages = builtPages();
const html = new Map(pages.map((p) => [p.path, readFileSync(p.file, 'utf8')]));
const ids = (h) => new Set([...h.matchAll(/\sid=["']([^"']+)["']/g)].map((m) => m[1]));
const problems = [];
let count = 0;

function resolve(path) {
  if (FUNCTIONS.has(path)) return true;
  const file = join(STATIC_DIR, decodeURIComponent(path));
  return existsSync(file) && (!path.endsWith('/') || existsSync(join(file, 'index.html'))) ? true : existsSync(file + '.html');
}

for (const { path: from } of pages) {
  const h = html.get(from);
  for (const m of h.matchAll(/\s(?:href|src|action)=["']([^"']+)["']/g)) {
    const url = m[1];
    if (!url.startsWith('/') && !url.startsWith('#')) continue;
    if (url.startsWith('//')) continue;
    count++;
    const [rawPath, frag] = url.split('#');
    const path = rawPath || from;
    if (!resolve(path)) problems.push(`${from}: ${url} does not resolve`);
    else if (frag && html.has(path) && !ids(html.get(path)).has(frag)) problems.push(`${from}: ${url} has no #${frag} on ${path}`);
  }
}

if (problems.length) {
  console.error(`links: ${problems.length} broken of ${count}\n- ` + problems.join('\n- '));
  process.exit(1);
}
console.log(`links: ${count} internal links and fragments on ${pages.length} page(s) resolve`);
