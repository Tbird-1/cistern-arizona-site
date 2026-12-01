// npm run prelaunch: everything that must be settled before the site goes live.
// Lists every placeholder and TODO, and exits 1 while any remain. Not part of CI yet.
//
// It checks, in order:
//  1. SITE_URL in src/config/site.ts is a real https address (not ".example", ".vercel.app" or localhost).
//  2. Every fact in PLACEHOLDERS (contact email, email provider name, retention period, data year) is filled in.
//  3. DONATIONS_ENABLED is still false (turning it on is a decision for the board, never part of this list).
//  4. No TODO / FIXME / TBD / XXX / PLACEHOLDER marker is left in the site's source, public files or docs.
// It can't see Vercel, so the email key and the domain settings are on the owner's checklist (README.md).
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { PLACEHOLDERS, SITE_URL, DONATIONS_ENABLED } from '../src/config/site.ts';

const todo = [];

// 1. SITE_URL
try {
  const u = new URL(SITE_URL);
  if (u.protocol !== 'https:') todo.push(`SITE_URL is not https: ${SITE_URL}`);
  else if (/\.example$/i.test(u.hostname) || /\.vercel\.app$/i.test(u.hostname) || u.hostname === 'localhost') {
    todo.push(`SITE_URL is still a stand-in (${SITE_URL}); set the real domain in src/config/site.ts`);
  }
  if (u.pathname !== '/' || SITE_URL.endsWith('/')) todo.push(`SITE_URL must be just the origin, with no path or trailing slash: ${SITE_URL}`);
} catch {
  todo.push(`SITE_URL is not a valid URL: ${SITE_URL}`);
}

// 2. Placeholders
for (const p of PLACEHOLDERS) if (!p.value) todo.push(`${p.name} shows as [${p.marker}] (${p.usedIn}); fill it in src/config/site.ts`);

// 3. Donations
if (DONATIONS_ENABLED !== false) todo.push('DONATIONS_ENABLED must be false until the board confirms 501(c)(3) status');

// 4. Markers in the files that ship or document the site
const files = execFileSync('git', ['ls-files', 'src', 'public', 'vercel.json', 'astro.config.mjs', 'README.md', 'SECURITY.md', '.env.example'], { encoding: 'utf8' })
  .split('\n')
  .filter((f) => f && !/\.(png|ico|woff2?|jpg|jpeg|webp|avif)$/i.test(f));
const MARKER = /\b(TODO|FIXME|TBD|XXX|PLACEHOLDER)\b/;
for (const f of files) {
  readFileSync(f, 'utf8')
    .split('\n')
    .forEach((line, i) => {
      if (MARKER.test(line)) todo.push(`${f}:${i + 1}: ${line.trim().slice(0, 100)}`);
    });
}

if (todo.length) {
  console.log(`prelaunch: ${todo.length} thing(s) still to settle before launch:\n`);
  for (const t of todo) console.log(`  - ${t}`);
  console.log('\nNot visible from here (see the owner checklist in README.md): the email key in Vercel, the domain in Vercel, the Firewall rule.');
  process.exit(1);
}
console.log('prelaunch: nothing left to settle in the repository. Now do the owner checklist in README.md.');
