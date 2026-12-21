/**
 * Waitlist handler (owner decision D1). Plain TypeScript with no Astro imports, so
 * the Vercel function (src/pages/api/waitlist.ts) and the local gate server
 * (scripts/serve.mjs, via Node's type stripping) run exactly the same code.
 *
 * - No provider configured (the default until the owner adds a key in Vercel):
 *   nothing is stored and nothing is sent anywhere; the visitor is told so.
 * - JavaScript off: the form POSTs urlencoded data and gets a 303 to a fragment
 *   (#joined, #waitlist-error, #waitlist-offline) that CSS :target reveals.
 * - JavaScript on: the page sends JSON with Accept: application/json and gets JSON.
 * - The email service sits behind the EmailProvider interface (email-provider.ts), chosen by the
 *   EMAIL_PROVIDER variable. The key is read from EMAIL_API_KEY only. It is never logged or returned.
 *
 * Checks, in order (each answers with a generic message, never with request details):
 *  1. POST only: anything else is 405 with Allow: POST.
 *  2. Origin: only the site's own origins (see allowedOrigins): otherwise 403.
 *  3. Content type: JSON or urlencoded form only: otherwise 415.
 *  4. Body size: over MAX_BODY bytes is 413.
 *  5. Shape: unparseable bodies, unknown or repeated fields and non-text values are 400.
 *  6. Honeypot: a filled "website" field gets a fake success and nothing is sent.
 *  8. Field rules (validate): 422 with a message per field.
 *  9. No provider key: 503 "not open yet". Otherwise the provider call, with a timeout.
 *
 * Logging: one line per request with the outcome and status code, plus the provider's status or the error's type when a signup fails. Emails, names,
 * ZIP codes, roles, IP addresses and the key are never logged.
 *
 * Double opt-in: every adapter must make the person confirm by email (see email-provider.ts;
 * for Buttondown, never sending `type`). The success message therefore asks people to check
 * their email rather than saying they are subscribed. What the owner must set up is in
 * README.md and PLAN.md (open questions, email provider).
 */

import { ROLES, resolveProvider } from './email-provider.ts';
import type { FetchLike, WaitlistEntry } from './email-provider.ts';

export { ROLES };
export type { WaitlistEntry };

/** The only fields the form sends. "website" is the honeypot. */
export const ALLOWED_FIELDS = ['name', 'email', 'zip', 'role', 'website'] as const;

/** Largest accepted request body, in bytes. The real form sends well under 1 KB. */
export const MAX_BODY = 10_000;

/** How long the provider call may take before the visitor gets the generic error. */
export const PROVIDER_TIMEOUT_MS = 8000;

export type FieldErrors = Partial<Record<'name' | 'email' | 'zip' | 'role', string>>;

export type Outcome = 'joined' | 'invalid' | 'offline' | 'error';

export interface WaitlistEnv {
  /** Which email service to use, e.g. "buttondown". Empty means signups aren't open. */
  EMAIL_PROVIDER?: string;
  /** The email service's API key. Secret: set only in Vercel. */
  EMAIL_API_KEY?: string;
  /** The site's public URL, passed in from SITE_URL in src/config/site.ts. */
  SITE_URL?: string;
  /** Vercel system environment variables. VERCEL is "1" on Vercel. */
  VERCEL?: string;
  VERCEL_URL?: string;
  VERCEL_BRANCH_URL?: string;
  VERCEL_PROJECT_PRODUCTION_URL?: string;
}

export interface WaitlistRequest {
  method: string;
  contentType: string;
  accept: string;
  body: string;
  /** Set by the caller when it stopped reading because the body passed MAX_BODY. */
  bodyTooLarge?: boolean;
  /** The Origin header, or '' when absent. */
  origin?: string;
  /** The Sec-Fetch-Site header, or '' when absent. */
  secFetchSite?: string;
}

export interface WaitlistResponse {
  status: number;
  headers: Record<string, string>;
  body: string;
  /** Why a signup failed. For the log line only; never sent to the visitor. */
  reason?: string;
}

export interface HandlerOptions {
  /** The provider call. Defaults to the global fetch; tests pass a fake. */
  fetch?: FetchLike;
  timeoutMs?: number;
  /** Receives one line per request: outcome, status code and, for a failed signup, the reason. */
  log?: (line: string) => void;
}

/**
 * True only when a supported provider and its key are both set. The page reads this at
 * build time to show the "signups aren't open yet" notice, so a redeploy is needed
 * after the owner adds the key in Vercel. Only the boolean reaches the page, never the key.
 */
export function isWaitlistLive(env: WaitlistEnv): boolean {
  return resolveProvider(env) !== null;
}

/** Messages shown under fields. Shared with the browser script so both paths say the same thing. */
export const MESSAGES = {
  email: 'Enter an email address, like name@example.com.',
  zip: 'Enter a 5-digit ZIP code, or leave it blank.',
  role: 'Choose one of the options.',
  name: 'Keep your name under 100 characters.',
} as const;

/** Plain-text answers for the no-JavaScript form when a request is refused before validation. */
const REFUSED_TEXT: Record<number, string> = {
  400: 'This request could not be read. Please go back and try again.',
  403: 'This request was not accepted. Please go back and try again.',
  405: 'Method not allowed',
  413: 'This request is too large. Please go back and try again.',
  415: 'This request could not be read. Please go back and try again.',
};

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function validate(input: Record<string, unknown>): { entry: WaitlistEntry; errors: FieldErrors } {
  const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  const entry: WaitlistEntry = {
    name: str(input.name),
    email: str(input.email).toLowerCase(),
    zip: str(input.zip),
    role: str(input.role) || ROLES[0],
  };
  const errors: FieldErrors = {};
  if (!EMAIL.test(entry.email) || entry.email.length > 254) errors.email = MESSAGES.email;
  if (entry.zip && !/^\d{5}$/.test(entry.zip)) errors.zip = MESSAGES.zip;
  if (!(ROLES as readonly string[]).includes(entry.role)) errors.role = MESSAGES.role;
  if ([...entry.name].length > 100) errors.name = MESSAGES.name;
  return { entry, errors };
}

// ---- Origin ----

function originOf(value: string | undefined, defaultScheme: string): string | null {
  const v = (value || '').trim();
  if (!v) return null;
  try {
    return new URL(/^[a-z]+:\/\//i.test(v) ? v : `${defaultScheme}://${v}`).origin;
  } catch {
    return null;
  }
}

/**
 * The origins allowed to post: SITE_URL's origin, the Vercel deployment URLs (Vercel
 * gives host names only; they are always served over https), and, only when not
 * running on Vercel, http://localhost, 127.0.0.1 and [::1] on any port for local work.
 */
export function allowedOrigins(env: WaitlistEnv): { exact: Set<string>; local: boolean } {
  const exact = new Set<string>();
  const site = originOf(env.SITE_URL, 'https');
  if (site) exact.add(site);
  for (const host of [env.VERCEL_URL, env.VERCEL_BRANCH_URL, env.VERCEL_PROJECT_PRODUCTION_URL]) {
    const o = originOf(host, 'https');
    if (o && o.startsWith('https://')) exact.add(o);
  }
  return { exact, local: !(env.VERCEL || '').trim() };
}

/**
 * Origin header first. Browsers send it on every form POST and fetch POST; only when it
 * is missing does Sec-Fetch-Site: same-origin count. With neither, the request is refused.
 */
export function isAllowedOrigin(origin: string | undefined, secFetchSite: string | undefined, env: WaitlistEnv): boolean {
  const o = (origin || '').trim();
  if (!o) return (secFetchSite || '').trim().toLowerCase() === 'same-origin';
  const { exact, local } = allowedOrigins(env);
  if (exact.has(o)) return true;
  if (!local) return false;
  try {
    const u = new URL(o);
    return u.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname) && u.origin === o;
  } catch {
    return false;
  }
}

// ---- Body ----

/** Reads a request body as UTF-8, stopping at `max` bytes. Returns null if it is larger. */
export async function readLimited(stream: ReadableStream<Uint8Array> | null, max = MAX_BODY): Promise<string | null> {
  if (!stream) return '';
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    all.set(c, at);
    at += c.byteLength;
  }
  return new TextDecoder().decode(all);
}

type MediaType = 'json' | 'form' | null;

function mediaType(contentType: string): MediaType {
  const t = contentType.split(';')[0].trim().toLowerCase();
  if (t === 'application/json') return 'json';
  if (t === 'application/x-www-form-urlencoded') return 'form';
  return null;
}

/** Parses the body into string fields. Null when it can't be read or has unexpected fields. */
function parseBody(type: 'json' | 'form', body: string): Record<string, string> | null {
  const allowed = new Set<string>(ALLOWED_FIELDS);
  const out: Record<string, string> = {};
  if (type === 'json') {
    let v: unknown;
    try {
      v = JSON.parse(body);
    } catch {
      return null;
    }
    if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
    for (const [k, val] of Object.entries(v)) {
      if (!allowed.has(k) || typeof val !== 'string') return null;
      out[k] = val;
    }
    return out;
  }
  for (const [k, val] of new URLSearchParams(body)) {
    if (!allowed.has(k) || Object.hasOwn(out, k)) return null;
    out[k] = val;
  }
  return out;
}

// ---- Responses ----

const NO_STORE = { 'cache-control': 'no-store' };

function respond(outcome: Outcome, wantsJson: boolean, errors: FieldErrors = {}): WaitlistResponse {
  const codes: Record<Outcome, number> = { joined: 200, invalid: 422, offline: 503, error: 502 };
  if (wantsJson) {
    return {
      status: codes[outcome],
      headers: { 'content-type': 'application/json; charset=utf-8', ...NO_STORE },
      body: JSON.stringify({ outcome, errors }),
    };
  }
  const fragment = { joined: 'joined', invalid: 'waitlist-error', error: 'waitlist-error', offline: 'waitlist-offline' }[outcome];
  return { status: 303, headers: { location: `/#${fragment}`, ...NO_STORE }, body: '' };
}

/** A refusal before validation. JSON callers get outcome "error", so the page shows its general error. */
function refuse(status: number, wantsJson: boolean, extra: Record<string, string> = {}): WaitlistResponse {
  if (wantsJson) {
    return {
      status,
      headers: { 'content-type': 'application/json; charset=utf-8', ...NO_STORE, ...extra },
      body: JSON.stringify({ outcome: 'error', errors: {} }),
    };
  }
  return { status, headers: { 'content-type': 'text/plain; charset=utf-8', ...NO_STORE, ...extra }, body: REFUSED_TEXT[status] };
}

export async function handleWaitlist(req: WaitlistRequest, env: WaitlistEnv, opts: HandlerOptions = {}): Promise<WaitlistResponse> {
  const log = opts.log || ((line: string) => console.info(line));
  const res = await decide(req, env, opts);
  const outcome = res.headers.location?.split('#')[1] || (res.body.startsWith('{') ? JSON.parse(res.body).outcome : 'refused');
  log(`waitlist: ${outcome} ${res.status}${res.reason ? ` (${res.reason})` : ''}`);
  return res;
}

async function decide(req: WaitlistRequest, env: WaitlistEnv, opts: HandlerOptions): Promise<WaitlistResponse> {
  const wantsJson = req.accept.includes('application/json');
  if (req.method !== 'POST') return refuse(405, false, { allow: 'POST' });

  if (!isAllowedOrigin(req.origin, req.secFetchSite, env)) return refuse(403, wantsJson);

  const type = mediaType(req.contentType);
  if (!type) return refuse(415, wantsJson);

  if (req.bodyTooLarge || new TextEncoder().encode(req.body).byteLength > MAX_BODY) return refuse(413, wantsJson);

  const input = parseBody(type, req.body);
  if (!input) return refuse(400, wantsJson);

  // Hidden field that people never see or fill; bots often do. Pretend it worked, send nothing.
  if ((input.website || '').trim() !== '') return respond('joined', wantsJson);

  const { entry, errors } = validate(input);
  if (Object.keys(errors).length) return respond('invalid', wantsJson, errors);

  const chosen = resolveProvider(env);
  if (!chosen) return respond('offline', wantsJson);

  try {
    const fetchImpl = opts.fetch || (fetch as unknown as FetchLike);
    const result = await chosen.provider.subscribe(entry, chosen.apiKey, fetchImpl, opts.timeoutMs ?? PROVIDER_TIMEOUT_MS);
    // 'duplicate' looks the same as a new signup, so the form can't reveal who is subscribed.
    if (typeof result === 'number') return { ...respond('error', wantsJson), reason: `provider ${result}` };
    return respond('joined', wantsJson);
  } catch (e) {
    // Network failure or timeout. Only the error's type is logged: its message could hold the key or an address.
    return { ...respond('error', wantsJson), reason: `provider ${e instanceof Error ? e.name : 'Error'}` };
  }
}
