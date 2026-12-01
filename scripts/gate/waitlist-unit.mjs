// Unit test for the waitlist handler (src/lib/waitlist.ts), run directly by Node's
// type stripping. Covers every outcome without any network: the provider is faked.
// Usage: node scripts/gate/waitlist-unit.mjs   (exit 1 on any failure)
import { handleWaitlist, MESSAGES } from '../../src/lib/waitlist.ts';

const F = 'application/x-www-form-urlencoded';
const J = 'application/json';
const form = (o) => new URLSearchParams(o).toString();
const KEY = { WAITLIST_PROVIDER: 'buttondown', WAITLIST_API_KEY: 'unit-test-key' }; // gate-secrets: fake-value
const calls = [];
const provider = (status, text = '') => async (url, init) => {
  calls.push({ url, auth: init.headers.Authorization, body: JSON.parse(init.body) });
  return { status, text: async () => text };
};
const offline = async () => {
  throw new Error('provider must not be called when no key is set');
};

const CASES = [
  ['GET is refused', { method: 'GET', contentType: '', accept: '', body: '' }, {}, offline, 405, null],
  ['no key, form: nothing sent, offline', { method: 'POST', contentType: F, accept: 'text/html', body: form({ email: 'a@b.co' }) }, {}, offline, 303, '/#waitlist-offline'],
  ['no key, JSON: offline', { method: 'POST', contentType: J, accept: J, body: '{"email":"a@b.co"}' }, {}, offline, 503, { outcome: 'offline', errors: {} }],
  ['bad email, form', { method: 'POST', contentType: F, accept: '', body: form({ email: 'nope' }) }, KEY, offline, 303, '/#waitlist-error'],
  ['bad ZIP, JSON', { method: 'POST', contentType: J, accept: J, body: '{"email":"a@b.co","zip":"12"}' }, KEY, offline, 422, { outcome: 'invalid', errors: { zip: MESSAGES.zip } }],
  ['unknown role, JSON', { method: 'POST', contentType: J, accept: J, body: '{"email":"a@b.co","role":"Admin"}' }, KEY, offline, 422, { outcome: 'invalid', errors: { role: MESSAGES.role } }],
  ['malformed JSON', { method: 'POST', contentType: J, accept: J, body: '{' }, KEY, offline, 422, { outcome: 'invalid', errors: { email: MESSAGES.email } }],
  ['honeypot filled: pretend success, send nothing', { method: 'POST', contentType: F, accept: '', body: form({ email: 'a@b.co', website: 'x' }) }, KEY, offline, 303, '/#joined'],
  ['provider accepts', { method: 'POST', contentType: J, accept: J, body: '{"email":" A@B.co ","name":"Ana","zip":"85001","role":"Volunteer"}' }, KEY, provider(201), 200, { outcome: 'joined', errors: {} }],
  ['already subscribed counts as joined', { method: 'POST', contentType: F, accept: '', body: form({ email: 'a@b.co' }) }, KEY, provider(400, 'already subscribed'), 303, '/#joined'],
  ['provider fails', { method: 'POST', contentType: J, accept: J, body: '{"email":"a@b.co"}' }, KEY, provider(500), 502, { outcome: 'error', errors: {} }],
  ['network error', { method: 'POST', contentType: J, accept: J, body: '{"email":"a@b.co"}' }, KEY, async () => { throw new Error('net'); }, 502, { outcome: 'error', errors: {} }],
  ['oversized body', { method: 'POST', contentType: J, accept: J, body: JSON.stringify({ email: 'a@b.co', name: 'x'.repeat(20000) }) }, KEY, offline, 422, null],
];

const problems = [];
for (const [name, req, env, fetchImpl, status, expect] of CASES) {
  const r = await handleWaitlist(req, env, fetchImpl);
  if (r.status !== status) problems.push(`${name}: status ${r.status}, want ${status}`);
  if (typeof expect === 'string' && r.headers.location !== expect) problems.push(`${name}: location ${r.headers.location}, want ${expect}`);
  if (expect && typeof expect === 'object' && r.body !== JSON.stringify(expect)) problems.push(`${name}: body ${r.body}, want ${JSON.stringify(expect)}`);
  if (r.body.includes('unit-test-key')) problems.push(`${name}: response leaks the API key`);
}
const sent = calls.find((c) => c.body.metadata?.name === 'Ana');
if (!sent || sent.body.email_address !== 'a@b.co' || sent.auth !== 'Token unit-test-key' || sent.body.metadata.zip !== '85001') {
  problems.push(`provider request malformed: ${JSON.stringify(sent)}`);
}
if (problems.length) {
  console.error(`waitlist-unit: ${problems.length} problem(s)\n- ` + problems.join('\n- '));
  process.exit(1);
}
console.log(`waitlist-unit: ${CASES.length} cases pass (no key = nothing sent; key never echoed)`);
