// Static checks on the built HTML (no browser):
//  1. Legal: every page carries the exact in-formation notice inside its <footer>;
//     no donate calls to action or tax-deductible wording outside that notice;
//     DONATIONS_ENABLED is false.
//  2. Privacy: no third-party URLs in src/href/action attributes.
//  3. Placeholders: the missing facts listed in src/config/site.ts (PLACEHOLDERS). Each unfilled
//     one must render as its [marker] (and every marker on the site must be in that list), so the
//     owner's list is complete. Unfilled ones are warnings; PLACEHOLDERS_STRICT=1 (right before
//     launch, decision D12) makes them failures. The old "[PLACEHOLDER: …]" form is not allowed.
// Usage: node scripts/gate/check-built.mjs   (exit 1 on any failure)
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { builtPages, visibleText, REPORT_DIR } from './pages.mjs';

const CONFIG = 'src/config/site.ts';
const configSrc = readFileSync(new URL('../../' + CONFIG, import.meta.url), 'utf8');
const { PLACEHOLDERS } = await import('../../' + CONFIG);
const NOTICE = configSrc.match(/LEGAL_NOTICE =\s*'([^']+)'/)?.[1];
const problems = [];

if (!NOTICE) problems.push(`could not read LEGAL_NOTICE from ${CONFIG}`);
if (!/export const DONATIONS_ENABLED = false as const;/.test(configSrc)) {
  problems.push(`${CONFIG}: DONATIONS_ENABLED is not \`false as const\``);
}

// Origins a page may reference. The site's own canonical/OG host is allowed.
const site = process.env.SITE_URL || 'https://cistern-arizona.example';
const ALLOWED_ORIGINS = new Set([new URL(site).origin, 'http://www.w3.org']);

const markersOnPages = new Map(); // name -> Set of page paths
const pages = builtPages();
if (!pages.length) problems.push('no built pages found; run `npm run build` first');

for (const { file, path } of pages) {
  const html = readFileSync(file, 'utf8');

  // 1a. Exact notice inside the footer.
  const footer = html.match(/<footer[\s\S]*?<\/footer>/i)?.[0] ?? '';
  if (!visibleText(footer).includes(NOTICE)) problems.push(`${path}: footer is missing the exact in-formation notice`);

  // 1b. Donation / tax wording outside the notice.
  const text = visibleText(html).split(NOTICE).join(' ');
  if (/tax[\s-]*deductib/i.test(text)) problems.push(`${path}: "tax-deductible" wording outside the legal notice`);
  for (const m of html.matchAll(/<(a|button)\b[^>]*>([\s\S]*?)<\/\1>/gi)) {
    const label = visibleText(m[2]);
    if (/\bdonat/i.test(label) || /\bgive now\b/i.test(label)) problems.push(`${path}: donation call to action "${label}"`);
  }
  if (/(every\.org|donorbox|givebutter|paypal\.com\/donate|\/donate\b)/i.test(html)) {
    problems.push(`${path}: references a donation service or /donate URL`);
  }

  // 2. Third-party URLs in attributes that load or send something.
  for (const m of html.matchAll(/\s(src|href|action|srcset|poster|data)\s*=\s*["']([^"']+)["']/gi)) {
    for (const url of m[2].split(',').map((s) => s.trim().split(/\s+/)[0])) {
      if (!/^https?:\/\//i.test(url)) continue;
      const origin = new URL(url).origin;
      if (!ALLOWED_ORIGINS.has(origin)) problems.push(`${path}: third-party URL in ${m[1]}: ${url}`);
    }
  }

  // 3. Placeholder markers rendered on this page (components/Fact.astro).
  for (const m of html.matchAll(/<span class="todo"[^>]*data-placeholder="([^"]+)"[^>]*>([\s\S]*?)<\/span>/g)) {
    const p = PLACEHOLDERS.find((x) => x.name === m[1]);
    if (!p) problems.push(`${path}: marker for "${m[1]}", which is not in PLACEHOLDERS in ${CONFIG}`);
    else if (p.value !== null) problems.push(`${path}: ${m[1]} is filled in but still renders as a marker`);
    else if (visibleText(m[2]) !== `[${p.marker}]`) problems.push(`${path}: ${m[1]} renders as "${visibleText(m[2])}", want "[${p.marker}]"`);
    if (!markersOnPages.has(m[1])) markersOnPages.set(m[1], new Set());
    markersOnPages.get(m[1]).add(path);
  }
  // Loose brackets outside the config (the retired "[PLACEHOLDER: …]" form, or a hand-typed "[TODO]").
  const loose = visibleText(html.replace(/<span class="todo"[^>]*>[\s\S]*?<\/span>/g, ' ')).match(/\[(PLACEHOLDER|TODO|TBD)[^\]]*\]/gi);
  for (const t of loose || []) problems.push(`${path}: "${t}" is typed into the page; put the fact in ${CONFIG} instead`);
}

// 4. Waitlist honesty: with no provider configured at build time, the home page must say
//    up front (before anyone types) that signups aren't open yet.
{
  const provider = (process.env.WAITLIST_PROVIDER || '').trim().toLowerCase();
  const live = provider === 'buttondown' && (process.env.WAITLIST_API_KEY || '').trim() !== '';
  const home = pages.find((p) => p.path === '/');
  if (home && !live) {
    const html = readFileSync(home.file, 'utf8');
    const formAt = html.indexOf('data-waitlist-form');
    const noticeAt = html.indexOf('data-waitlist-not-live');
    if (noticeAt < 0 || !visibleText(html).includes("Signups aren't open yet.")) problems.push('/: waitlist has no "Signups aren\'t open yet." notice while no provider is configured');
    else if (noticeAt > formAt) problems.push('/: the "not open yet" notice comes after the form instead of before it');
  }
}

// 5. Every unfilled fact in the config shows up on the site (else the sentence that needs it is gone).
const strict = process.env.PLACEHOLDERS_STRICT === '1';
const inventory = PLACEHOLDERS.map((p) => ({ name: p.name, marker: `[${p.marker}]`, filled: p.value !== null, usedIn: p.usedIn, pages: [...(markersOnPages.get(p.name) || [])] }));
const unfilled = inventory.filter((p) => !p.filled);
for (const p of unfilled) {
  if (!p.pages.length) problems.push(`${p.name} is unfilled but its marker is on no page (${p.usedIn})`);
  if (strict) problems.push(`${p.name} is not filled in (${CONFIG}); PLACEHOLDERS_STRICT=1`);
}

mkdirSync(REPORT_DIR, { recursive: true });
writeFileSync(REPORT_DIR + 'placeholders.json', JSON.stringify(inventory, null, 2));

console.log(`check-built: ${pages.length} page(s): ${pages.map((p) => p.path).join(', ')}`);
console.log(`check-built: ${unfilled.length} of ${inventory.length} placeholder(s) in ${CONFIG} not filled in yet`);
for (const p of unfilled) console.log(`  WARNING ${p.marker}  ${p.name}: ${p.usedIn}  (${p.pages.join(', ') || 'not on any page'})`);
if (problems.length) {
  console.error(`check-built: ${problems.length} problem(s)\n- ` + problems.join('\n- '));
  process.exit(1);
}
console.log('check-built: legal notice, donation wording and third-party URL checks pass');
