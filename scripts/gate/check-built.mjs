// Static checks on the built HTML (no browser):
//  1. Legal: every page carries the exact in-formation notice inside its <footer>;
//     no donate calls to action or tax-deductible wording outside that notice;
//     DONATIONS_ENABLED is false.
//  2. Privacy: no third-party URLs in src/href/action attributes.
//  3. Placeholders: the missing facts listed in src/config/site.ts (PLACEHOLDERS). Each unfilled
//     one must render as its [marker] (and every marker on the site must be in that list), so the
//     owner's list is complete. Unfilled ones are warnings; PLACEHOLDERS_STRICT=1 (right before
//     launch, decision D12) makes them failures. The old "[PLACEHOLDER: …]" form is not allowed.
//  4. CSP readiness (Stage 4): no inline executable <script> (every script has a src;
//     only JSON data blocks may be inline), no <style> element, no style="" attribute,
//     no on*="" event-handler attribute and no javascript: URL, so the CSP in vercel.json
//     can stay script-src 'self' and style-src 'self' with no 'unsafe-inline' or hashes.
// Usage: node scripts/gate/check-built.mjs   (exit 1 on any failure)
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { builtPages, visibleText, REPORT_DIR } from './pages.mjs';

const CONFIG = 'src/config/site.ts';
const configSrc = readFileSync(new URL('../../' + CONFIG, import.meta.url), 'utf8');
const { PLACEHOLDERS, SITE_URL } = await import('../../' + CONFIG);
const { resolveProvider } = await import('../../src/lib/email-provider.ts');
const NOTICE = configSrc.match(/LEGAL_NOTICE =\s*'([^']+)'/)?.[1];
const problems = [];

if (!NOTICE) problems.push(`could not read LEGAL_NOTICE from ${CONFIG}`);
if (!/export const DONATIONS_ENABLED = false as const;/.test(configSrc)) {
  problems.push(`${CONFIG}: DONATIONS_ENABLED is not \`false as const\``);
}

// Origins a page may reference. The site's own canonical/OG host is allowed.
const ALLOWED_ORIGINS = new Set([new URL(SITE_URL).origin, 'http://www.w3.org']);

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

  // 4. Nothing inline that the CSP (script-src 'self'; style-src 'self') would block.
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    const attrs = m[1];
    const type = attrs.match(/\stype\s*=\s*["']?([^"'\s>]+)/i)?.[1]?.toLowerCase() || '';
    const isData = type === 'application/json' || type === 'application/ld+json';
    if (!isData && !/\ssrc\s*=/i.test(attrs)) problems.push(`${path}: inline executable <script${attrs}> (move it to a file; the CSP is script-src 'self')`);
    if (!isData && m[2].trim()) problems.push(`${path}: <script${attrs}> has inline content`);
  }
  if (/<style\b/i.test(html)) problems.push(`${path}: inline <style> element (the CSP is style-src 'self')`);
  for (const m of html.matchAll(/<[a-z][^>]*?\sstyle\s*=\s*["'][^"']*["']/gi)) problems.push(`${path}: style="" attribute: ${m[0].slice(0, 80)}`);
  for (const m of html.matchAll(/<[a-z][^>]*?\s(on[a-z]+)\s*=/gi)) problems.push(`${path}: inline event handler ${m[1]}=""`);
  if (/(href|src|action)\s*=\s*["']\s*javascript:/i.test(html)) problems.push(`${path}: javascript: URL`);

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
  const live = resolveProvider(process.env) !== null;
  const home = pages.find((p) => p.path === '/');
  if (home && !live) {
    const html = readFileSync(home.file, 'utf8');
    const formAt = html.indexOf('data-waitlist-form');
    const noticeAt = html.indexOf('data-waitlist-not-live');
    if (noticeAt < 0 || !visibleText(html).includes("Signups aren't open yet.")) problems.push('/: waitlist has no "Signups aren\'t open yet." notice while no provider is configured');
    else if (noticeAt > formAt) problems.push('/: the "not open yet" notice comes after the form instead of before it');
  }
}

// 4b. Double opt-in: a signup is only pending until the person clicks the provider's
//     confirmation link, so the success message must ask them to confirm and must not
//     say they're already on the list.
{
  const home = pages.find((p) => p.path === '/');
  if (home) {
    const html = readFileSync(home.file, 'utf8');
    const joined = html.match(/<div id="joined"[\s\S]*?<\/div>/)?.[0] || '';
    const text = visibleText(joined);
    if (!joined) problems.push('/: no #joined success message');
    else if (!/confirm/i.test(text) || /you(?:'|’)re on the list\./i.test(text)) problems.push(`/: the success message must ask people to confirm by email, not say they're on the list ("${text.trim()}")`);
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

// 5. Share and search basics: the tags every page needs, one Organization JSON-LD block on the
//    home page (name, url, description only; no legal-status or tax claims), sitemap and robots.txt.
{
  const attr = (html, re) => html.match(re)?.[1];
  for (const { file, path } of pages) {
    const html = readFileSync(file, 'utf8');
    const meta = (key) => attr(html, new RegExp(`<meta\\s+(?:property|name)="${key}"\\s+content="([^"]*)"`, 'i')) ?? attr(html, new RegExp(`<meta\\s+content="([^"]*)"\\s+(?:property|name)="${key}"`, 'i'));
    if (!/<html[^>]*\slang="[a-z-]+"/i.test(html)) problems.push(`${path}: <html> has no lang`);
    if (!/<meta\s+name="viewport"/i.test(html)) problems.push(`${path}: no viewport meta`);
    const title = attr(html, /<title>([^<]*)<\/title>/i);
    if (!title || title.length > 60) problems.push(`${path}: title missing or over 60 characters (${title?.length})`);
    const desc = meta('description');
    if (!desc || desc.length > 160) problems.push(`${path}: description missing or over 160 characters (${desc?.length})`);
    for (const k of ['og:title', 'og:description', 'og:image', 'og:image:alt', 'og:url', 'og:type', 'twitter:card', 'twitter:title', 'twitter:description', 'twitter:image']) {
      if (!meta(k)) problems.push(`${path}: missing ${k}`);
    }
    for (const k of ['og:url', 'og:image', 'twitter:image']) {
      const v = meta(k);
      if (v && !v.startsWith(new URL(SITE_URL).origin + '/')) problems.push(`${path}: ${k} (${v}) does not start with SITE_URL`);
    }
    const noindex = /<meta\s+name="robots"\s+content="noindex"/i.test(html);
    if (path === '/404.html' && !noindex) problems.push('/404.html: must be noindex');
    if (path !== '/404.html') {
      const canonical = attr(html, /<link rel="canonical" href="([^"]*)"/i);
      if (canonical !== new URL(path, SITE_URL).href) problems.push(`${path}: canonical is ${canonical}, want ${new URL(path, SITE_URL).href}`);
    }
    const blocks = [...html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)];
    if (path === '/') {
      if (blocks.length !== 1) problems.push(`/: want exactly 1 JSON-LD block, found ${blocks.length}`);
      else {
        let data;
        try {
          data = JSON.parse(blocks[0][1]);
        } catch {
          problems.push('/: the JSON-LD block is not valid JSON');
        }
        if (data) {
          const keys = Object.keys(data).filter((k) => !k.startsWith('@')).sort().join(',');
          if (data['@type'] !== 'Organization' || keys !== 'description,name,url') problems.push(`/: JSON-LD must be an Organization with only name, url and description (found ${data['@type']}: ${keys})`);
          if (/nonprofit|non-profit|501|tax|charit|deductible/i.test(JSON.stringify(data))) problems.push('/: the JSON-LD makes a nonprofit or tax-status claim');
          if (data.url !== `${SITE_URL}/`) problems.push(`/: JSON-LD url is ${data.url}, want ${SITE_URL}/`);
        }
      }
    } else if (blocks.length) problems.push(`${path}: unexpected JSON-LD`);
  }
  const staticDir = new URL('../../.vercel/output/static/', import.meta.url);
  const read = (f) => {
    try {
      return readFileSync(new URL(f, staticDir), 'utf8');
    } catch {
      return null;
    }
  };
  const idx = read('sitemap-index.xml');
  const urls = read('sitemap-0.xml');
  if (!idx || !urls) problems.push('sitemap-index.xml or sitemap-0.xml is missing');
  else {
    if (!urls.includes(`<loc>${SITE_URL}/</loc>`)) problems.push('sitemap-0.xml does not list the home page at SITE_URL');
    if (/404/.test(urls)) problems.push('sitemap-0.xml lists the 404 page');
  }
  const robots = read('robots.txt');
  if (!robots || !robots.includes(`Sitemap: ${SITE_URL}/sitemap-index.xml`)) problems.push('robots.txt is missing or does not point at the sitemap under SITE_URL');
  const sec = read('.well-known/security.txt');
  if (!sec || !sec.includes(`Canonical: ${SITE_URL}/.well-known/security.txt`)) problems.push('security.txt is missing or its Canonical is not under SITE_URL');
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
console.log('check-built: legal notice, donation wording, third-party URL and no-inline-script/style checks pass');
