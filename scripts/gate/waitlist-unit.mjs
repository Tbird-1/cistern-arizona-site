// Unit test for the waitlist handler (src/lib/waitlist.ts), run directly by Node's
// type stripping. Covers every check and outcome without any network: the provider is
// faked. While the handler runs, console output is captured and must hold no personal
// data or key (only "waitlist: <outcome> <status>" lines).
// Usage: node scripts/gate/waitlist-unit.mjs   (exit 1 on any failure)
import {
  handleWaitlist,
  createRateLimiter,
  clientIp,
  readLimited,
  MESSAGES,
  ROLES,
  MAX_BODY,
  RATE_LIMIT,
  PROVIDER_TIMEOUT_MS,
} from '../../src/lib/waitlist.ts';

const F = 'application/x-www-form-urlencoded';
const J = 'application/json';
const SECRET = 'unit-test-key-7f3a'; // gate-secrets: fake-value
const KEY = { WAITLIST_PROVIDER: 'buttondown', WAITLIST_API_KEY: SECRET };
const LOCAL = 'http://localhost:4321';
// Distinctive personal data, so any trace of it in console output is easy to spot.
const PII = { name: 'Zelda Quokka', email: 'pii.person@example.com', zip: '85999' };

const problems = [];
const fail = (m) => problems.push(m);

// ---- console capture ----
const captured = [];
const original = {};
for (const k of ['log', 'info', 'warn', 'error', 'debug', 'trace']) {
  original[k] = console[k];
  console[k] = (...args) => captured.push(args.map(String).join(' '));
}

// ---- helpers ----
let ipN = 0;
const calls = [];
const provider = (status, text = '') => async (url, init) => {
  calls.push({ url, auth: init.headers.Authorization, body: JSON.parse(init.body), signal: init.signal });
  return { status, text: async () => text };
};
const mustNotCall = async () => {
  calls.push({ unexpected: true });
  throw new Error('provider must not be called here');
};
const responses = [];

/** One request. `body` is an object (encoded per type) or a raw string. */
async function send({ method = 'POST', type = J, accept = J, body = {}, origin = LOCAL, secFetchSite = '', ip, env = {}, fetch = mustNotCall, limiter, timeoutMs, bodyTooLarge, contentType } = {}) {
  const raw = typeof body === 'string' ? body : type === F ? new URLSearchParams(body).toString() : JSON.stringify(body);
  const res = await handleWaitlist(
    { method, contentType: contentType ?? type, accept, body: raw, bodyTooLarge, origin, secFetchSite, clientIp: ip ?? `192.0.2.${++ipN % 250}` },
    env,
    { fetch, limiter: limiter || createRateLimiter(), timeoutMs },
  );
  responses.push(res);
  return res;
}
const json = (r) => {
  try {
    return JSON.parse(r.body);
  } catch {
    return null;
  }
};
let count = 0;
function expect(name, r, status, check) {
  count++;
  if (r.status !== status) return fail(`${name}: status ${r.status}, want ${status} (${r.body})`);
  if (typeof check === 'string' && r.headers.location !== check) fail(`${name}: location ${r.headers.location}, want ${check}`);
  if (check && typeof check === 'object' && r.body !== JSON.stringify(check)) fail(`${name}: body ${r.body}, want ${JSON.stringify(check)}`);
  if (typeof check === 'function') {
    const msg = check(r);
    if (msg) fail(`${name}: ${msg}`);
  }
}
const ERR = { outcome: 'error', errors: {} };
const OFFLINE = { outcome: 'offline', errors: {} };
const JOINED = { outcome: 'joined', errors: {} };
const invalid = (errors) => ({ outcome: 'invalid', errors });
const ok = { email: 'a@b.co' };

// ---- 1. Method ----
for (const m of ['GET', 'PUT', 'DELETE', 'PATCH']) {
  expect(`${m} is refused`, await send({ method: m, body: '' }), 405, (r) => (r.headers.allow === 'POST' ? null : `Allow is ${r.headers.allow}`));
}

// ---- 2. Content type ----
expect('text/plain is 415', await send({ contentType: 'text/plain', body: 'email=a@b.co' }), 415, ERR);
expect('multipart is 415', await send({ contentType: 'multipart/form-data; boundary=x', body: '--x--' }), 415, ERR);
expect('missing content type is 415', await send({ contentType: '', body: '{}' }), 415, ERR);
expect('json-like suffix is 415', await send({ contentType: 'application/jsonp', body: '{}' }), 415, ERR);
expect('form 415 is plain text', await send({ contentType: 'text/plain', accept: 'text/html', body: 'x' }), 415, (r) => (/^text\/plain/.test(r.headers['content-type']) ? null : 'not text/plain'));
expect('JSON with charset accepted', await send({ contentType: 'application/json; charset=utf-8', body: ok }), 503, OFFLINE);
expect('form with charset accepted', await send({ type: F, contentType: 'application/x-www-form-urlencoded; charset=UTF-8', accept: '', body: ok }), 303, '/#waitlist-offline');

// ---- 3. Body size ----
expect('body over MAX_BODY is 413', await send({ body: JSON.stringify({ email: 'a@b.co', name: 'x'.repeat(MAX_BODY) }) }), 413, ERR);
expect('multi-byte body over MAX_BODY bytes is 413', await send({ body: JSON.stringify({ email: 'a@b.co', name: 'é'.repeat(MAX_BODY / 2) }) }), 413, ERR);
{
  const base = JSON.stringify(ok);
  const exact = base.slice(0, -1) + ' '.repeat(MAX_BODY - base.length) + '}';
  expect('body of exactly MAX_BODY bytes is read', await send({ body: exact }), 503, OFFLINE);
}
expect('caller-flagged oversize is 413', await send({ body: '', bodyTooLarge: true }), 413, ERR);
expect('form oversize is 413 plain text', await send({ type: F, accept: '', body: 'email=' + 'a'.repeat(MAX_BODY) }), 413, (r) => (r.headers.location ? 'redirected' : null));
if (MAX_BODY > 10_000) fail(`MAX_BODY is ${MAX_BODY}; keep it at 10000 or lower`);
{
  const stream = (n) => new Blob(['x'.repeat(n)]).stream();
  if ((await readLimited(stream(MAX_BODY), MAX_BODY))?.length !== MAX_BODY) fail('readLimited: a body of exactly MAX_BODY bytes must be read');
  if ((await readLimited(stream(MAX_BODY + 1), MAX_BODY)) !== null) fail('readLimited: a body over MAX_BODY must give null');
  count += 2;
}

// ---- 4. Shape: unknown fields, repeats, non-text values, unreadable bodies ----
expect('malformed JSON is 400', await send({ body: '{' }), 400, ERR);
expect('JSON array is 400', await send({ body: '[]' }), 400, ERR);
expect('JSON null is 400', await send({ body: 'null' }), 400, ERR);
expect('unknown JSON field is 400', await send({ body: { ...ok, admin: 'true' } }), 400, ERR);
expect('unknown form field is 400', await send({ type: F, accept: '', body: { ...ok, redirect: 'https://evil.example' } }), 400, (r) => (r.headers.location ? 'unknown field redirected' : null));
expect('__proto__ field is 400', await send({ body: '{"email":"a@b.co","__proto__":{"x":"1"}}' }), 400, ERR);
expect('repeated form field is 400', await send({ type: F, body: 'email=a%40b.co&email=c%40d.co' }), 400, ERR);
expect('non-string email is 400', await send({ body: { email: 123 } }), 400, ERR);
expect('array value is 400', await send({ body: { email: ['a@b.co'] } }), 400, ERR);
expect('all allowed fields accepted', await send({ body: { name: 'Ana', email: 'a@b.co', zip: '85001', role: 'Donor', website: '' } }), 503, OFFLINE);

// ---- 5. Field rules (valid and invalid edges) ----
const at = (local, domainLen) => `${local}@${'d'.repeat(domainLen - 3)}.co`;
const e254 = at('a'.repeat(64), 254 - 65);
const e255 = at('a'.repeat(64), 255 - 65);
if (e254.length !== 254 || e255.length !== 255) fail('test setup: email lengths wrong');
const valid = [
  ['email a@b.co', { email: 'a@b.co' }],
  ['email with spaces around, upper case', { email: '  A@B.Co ' }],
  ['email of 254 characters', { email: e254 }],
  ['name empty', { email: 'a@b.co', name: '' }],
  ['name of 100 characters', { email: 'a@b.co', name: 'n'.repeat(100) }],
  ['name of 100 accented characters', { email: 'a@b.co', name: 'é'.repeat(100) }],
  ['ZIP empty', { email: 'a@b.co', zip: '' }],
  ['ZIP 5 digits', { email: 'a@b.co', zip: '85001' }],
  ['ZIP 5 digits with spaces', { email: 'a@b.co', zip: ' 85001 ' }],
  ['role missing (defaults)', { email: 'a@b.co' }],
  ...ROLES.map((role) => [`role ${role}`, { email: 'a@b.co', role }]),
];
for (const [n, body] of valid) expect(`valid: ${n}`, await send({ body }), 503, OFFLINE);
const bad = [
  ['email missing', {}, { email: MESSAGES.email }],
  ['email no @', { email: 'nope' }, { email: MESSAGES.email }],
  ['email one-letter TLD', { email: 'a@b.c' }, { email: MESSAGES.email }],
  ['email with a space', { email: 'a b@c.co' }, { email: MESSAGES.email }],
  ['email two @', { email: 'a@b@c.co' }, { email: MESSAGES.email }],
  ['email of 255 characters', { email: e255 }, { email: MESSAGES.email }],
  ['name of 101 characters', { email: 'a@b.co', name: 'n'.repeat(101) }, { name: MESSAGES.name }],
  ['ZIP 4 digits', { email: 'a@b.co', zip: '8500' }, { zip: MESSAGES.zip }],
  ['ZIP 6 digits', { email: 'a@b.co', zip: '850011' }, { zip: MESSAGES.zip }],
  ['ZIP+4', { email: 'a@b.co', zip: '85001-1234' }, { zip: MESSAGES.zip }],
  ['ZIP letters', { email: 'a@b.co', zip: 'abcde' }, { zip: MESSAGES.zip }],
  ['role not offered', { email: 'a@b.co', role: 'Admin' }, { role: MESSAGES.role }],
  ['role in other case', { email: 'a@b.co', role: 'donor' }, { role: MESSAGES.role }],
];
for (const [n, body, errors] of bad) expect(`invalid: ${n}`, await send({ body, env: KEY }), 422, invalid(errors));
expect('invalid, no JS: 303 to the error', await send({ type: F, accept: 'text/html', body: { email: 'nope' }, env: KEY }), 303, '/#waitlist-error');

// ---- 6. Origin ----
const ON_VERCEL = { VERCEL: '1', VERCEL_URL: 'cistern-abc123.vercel.app', VERCEL_BRANCH_URL: 'cistern-git-stage.vercel.app', VERCEL_PROJECT_PRODUCTION_URL: 'cistern-arizona-site.vercel.app', SITE_URL: 'https://cistern.example.org/' };
const origins = [
  ['localhost, not on Vercel', LOCAL, '', {}, true],
  ['127.0.0.1, not on Vercel', 'http://127.0.0.1:61234', '', {}, true],
  ['[::1], not on Vercel', 'http://[::1]:4321', '', {}, true],
  ['SITE_URL origin', 'https://cistern.example.org', '', ON_VERCEL, true],
  ['VERCEL_URL', 'https://cistern-abc123.vercel.app', '', ON_VERCEL, true],
  ['VERCEL_BRANCH_URL', 'https://cistern-git-stage.vercel.app', '', ON_VERCEL, true],
  ['VERCEL_PROJECT_PRODUCTION_URL', 'https://cistern-arizona-site.vercel.app', '', ON_VERCEL, true],
  ['no Origin, Sec-Fetch-Site same-origin', '', 'same-origin', ON_VERCEL, true],
  ['localhost on Vercel', LOCAL, '', ON_VERCEL, false],
  ['other site', 'https://evil.example', '', ON_VERCEL, false],
  ['other site, not on Vercel', 'https://evil.example', '', {}, false],
  ['look-alike suffix', 'https://cistern.example.org.evil.example', '', ON_VERCEL, false],
  ['Vercel URL over http', 'http://cistern-abc123.vercel.app', '', ON_VERCEL, false],
  ['other vercel.app project', 'https://someone-else.vercel.app', '', ON_VERCEL, false],
  ['localhost look-alike', 'http://localhost.evil.example', '', {}, false],
  ['https localhost', 'https://localhost:4321', '', {}, false],
  ['Origin with a path', 'http://localhost:4321/x', '', {}, false],
  ['Origin "null"', 'null', 'same-origin', {}, false],
  ['other site even with same-origin Sec-Fetch-Site', 'https://evil.example', 'same-origin', ON_VERCEL, false],
  ['no Origin, cross-site', '', 'cross-site', {}, false],
  ['no Origin, same-site', '', 'same-site', {}, false],
  ['no Origin, no Sec-Fetch-Site', '', '', {}, false],
];
for (const [n, origin, secFetchSite, env, allowed] of origins) {
  const r = await send({ body: ok, origin, secFetchSite, env });
  expect(`origin ${allowed ? 'allowed' : 'denied'}: ${n}`, r, allowed ? 503 : 403, allowed ? OFFLINE : ERR);
}
expect('origin denied, no JS: plain 403, no redirect', await send({ type: F, accept: 'text/html', body: ok, origin: 'https://evil.example' }), 403, (r) =>
  r.headers.location || !/^text\/plain/.test(r.headers['content-type']) || /evil/.test(r.body) ? `unexpected ${JSON.stringify(r)}` : null,
);

// ---- 7. Honeypot ----
{
  const before = calls.length;
  expect('honeypot, no JS: fake success', await send({ type: F, accept: '', body: { ...ok, website: 'http://spam.example' }, env: KEY, fetch: provider(201) }), 303, '/#joined');
  expect('honeypot, JSON: fake success', await send({ body: { ...ok, website: 'x' }, env: KEY, fetch: provider(201) }), 200, JOINED);
  expect('honeypot with invalid fields: still fake success', await send({ body: { email: 'nope', website: 'x' }, env: KEY, fetch: provider(201) }), 200, JOINED);
  if (calls.length !== before) fail('honeypot: the provider was called');
  count++;
}

// ---- 8. Offline (no key) ----
expect('no key, no JS: offline', await send({ type: F, accept: 'text/html', body: ok }), 303, '/#waitlist-offline');
expect('no key, JSON: offline', await send({ body: ok }), 503, OFFLINE);
expect('provider without key: offline', await send({ body: ok, env: { WAITLIST_PROVIDER: 'buttondown' } }), 503, OFFLINE);
expect('key without supported provider: offline', await send({ body: ok, env: { WAITLIST_PROVIDER: 'mailchimp', WAITLIST_API_KEY: SECRET } }), 503, OFFLINE);

// ---- 9. Provider ----
{
  calls.length = 0;
  expect('provider accepts', await send({ body: { email: ' A@B.co ', name: PII.name, zip: '85001', role: 'Volunteer' }, env: KEY, fetch: provider(201) }), 200, JOINED);
  const sent = calls[0];
  if (!sent || sent.url !== 'https://api.buttondown.com/v1/subscribers' || sent.body.email_address !== 'a@b.co' || sent.auth !== `Token ${SECRET}` || sent.body.metadata.zip !== '85001' || sent.body.metadata.name !== PII.name) {
    fail(`provider request malformed: ${JSON.stringify(sent)}`);
  }
  // Double opt-in: no `type`, so Buttondown sends its confirmation email; and no IP address is passed on.
  if (sent && ('type' in sent.body || 'ip_address' in sent.body)) fail(`provider request must not set type or ip_address: ${JSON.stringify(sent.body)}`);
  if (!(sent?.signal instanceof AbortSignal)) fail('provider request has no timeout signal');
  count++;
}
expect('already subscribed counts as joined', await send({ type: F, accept: '', body: ok, env: KEY, fetch: provider(400, 'already subscribed') }), 303, '/#joined');
expect('other 400 is an error', await send({ body: ok, env: KEY, fetch: provider(400, 'invalid email') }), 502, ERR);
expect('provider 403 is an error', await send({ body: ok, env: KEY, fetch: provider(403, 'feature_disabled') }), 502, ERR);
expect('provider fails', await send({ body: ok, env: KEY, fetch: provider(500) }), 502, ERR);
expect('provider fails, no JS', await send({ type: F, accept: '', body: ok, env: KEY, fetch: provider(500) }), 303, '/#waitlist-error');
expect('network error naming the key: generic error', await send({ body: ok, env: KEY, fetch: async () => { throw new Error(`connect failed for Token ${SECRET} ${PII.email}`); } }), 502, ERR);

// ---- 10. Timeout ----
if (PROVIDER_TIMEOUT_MS < 5000 || PROVIDER_TIMEOUT_MS > 10000) fail(`PROVIDER_TIMEOUT_MS is ${PROVIDER_TIMEOUT_MS}; keep it around 8 s`);
{
  const hang = (url, init) =>
    new Promise((_, reject) => {
      init.signal.addEventListener('abort', () => reject(init.signal.reason));
    });
  const t0 = Date.now();
  // AbortSignal.timeout's timer doesn't keep Node running on its own (a server would).
  const keepAlive = setTimeout(() => {}, 5000);
  const r = await send({ body: ok, env: KEY, fetch: hang, timeoutMs: 50 });
  clearTimeout(keepAlive);
  expect('provider timeout: generic error', r, 502, ERR);
  if (Date.now() - t0 > 2000) fail('provider timeout: the request was not cut off');
}

// ---- 11. Rate limit ----
{
  let now = 1_000_000;
  const limiter = createRateLimiter({ now: () => now });
  const ip = '203.0.113.9';
  for (let i = 1; i <= RATE_LIMIT.limit; i++) expect(`rate limit: request ${i} allowed`, await send({ body: ok, ip, limiter }), 503, OFFLINE);
  const limited = await send({ body: ok, ip, limiter });
  expect(`rate limit: request ${RATE_LIMIT.limit + 1} is 429`, limited, 429, (r) => {
    const s = Number(r.headers['retry-after']);
    return Number.isInteger(s) && s > 0 && s <= RATE_LIMIT.windowMs / 1000 ? (r.body === JSON.stringify(ERR) ? null : `body ${r.body}`) : `Retry-After ${r.headers['retry-after']}`;
  });
  expect('rate limit, no JS: plain 429', await send({ type: F, accept: '', body: ok, ip, limiter }), 429, (r) => (r.headers['retry-after'] && !r.headers.location ? null : 'no Retry-After, or redirected'));
  expect('rate limit counts refused requests too', await send({ body: ok, ip, limiter, origin: 'https://evil.example' }), 429, ERR);
  expect('rate limit: another IP is not limited', await send({ body: ok, ip: '203.0.113.10', limiter }), 503, OFFLINE);
  expect('rate limit: GET is not counted (still 405)', await send({ method: 'GET', body: '', ip, limiter }), 405);
  now += RATE_LIMIT.windowMs + 1;
  expect('rate limit: allowed again after the window', await send({ body: ok, ip, limiter }), 503, OFFLINE);
  if (RATE_LIMIT.limit > 10 || RATE_LIMIT.windowMs < 60_000) fail(`RATE_LIMIT ${JSON.stringify(RATE_LIMIT)} is looser than intended`);
  // Memory stays bounded however many addresses appear.
  const small = createRateLimiter({ maxKeys: 3, now: () => now });
  for (let i = 0; i < 50; i++) small.hit(`198.51.100.${i}`);
  if (small.hit('198.51.100.49') !== 0) fail('rate limiter: maxKeys eviction dropped the newest key');
  count += 2;
}
{
  const h = (o) => (n) => o[n];
  const cases = [
    [{ 'x-forwarded-for': '203.0.113.5, 10.0.0.1' }, '203.0.113.5'],
    [{ 'x-real-ip': '203.0.113.6' }, '203.0.113.6'],
    [{ 'x-forwarded-for': ' 203.0.113.7 ', 'x-real-ip': '203.0.113.8' }, '203.0.113.7'],
    [{}, ''],
  ];
  for (const [headers, want] of cases) if (clientIp(h(headers)) !== want) fail(`clientIp(${JSON.stringify(headers)}) is ${clientIp(h(headers))}, want ${want}`);
  count += cases.length;
}

// ---- 12. PII in logs: a full signup with personal data, every outcome ----
for (const [env, fetch] of [[{}, mustNotCall], [KEY, provider(201)], [KEY, provider(500)], [KEY, async () => { throw new Error(PII.email); }]]) {
  await send({ body: { ...PII, role: 'Donor' }, env, fetch });
  await send({ type: F, accept: '', body: { ...PII, role: 'Donor' }, env, fetch });
}
await send({ body: { ...PII, zip: 'bad' }, env: KEY });

// ---- restore console, then check what was captured ----
Object.assign(console, original);
const leaks = [SECRET, PII.name, PII.email, PII.zip, '203.0.113', '192.0.2.'];
for (const line of captured) {
  if (!/^waitlist: [a-z-]+ \d{3}$/.test(line)) fail(`console output other than outcome + status: ${JSON.stringify(line)}`);
  for (const s of leaks) if (line.includes(s)) fail(`console output contains personal data or the key: ${JSON.stringify(line)}`);
}
if (!captured.length) fail('no log lines captured; the outcome log is missing');
if (captured.length !== responses.length) fail(`expected one log line per request (${responses.length}), got ${captured.length}`);
for (const r of responses) {
  if ((JSON.stringify(r.headers) + r.body).includes(SECRET)) fail(`a response leaks the API key: ${r.status}`);
  if (r.body.includes(PII.email) || r.body.includes(PII.name)) fail(`a response echoes personal data: ${r.status}`);
}
if (calls.some((c) => c.unexpected)) fail('the provider was called when it must not be (no key, invalid input, or refused request)');

if (problems.length) {
  console.error(`waitlist-unit: ${problems.length} problem(s)\n- ` + problems.join('\n- '));
  process.exit(1);
}
console.log(`waitlist-unit: ${count} checks over ${responses.length} requests pass (method, content type, size, fields, origin, honeypot, provider, timeout, rate limit; no key = nothing sent; key and personal data never echoed or logged)`);
