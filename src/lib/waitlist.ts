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
 * - The key is read from the environment only. It is never logged or returned.
 *
 * Checks, in order (each answers with a generic message, never with request details):
 *  1. POST only: anything else is 405 with Allow: POST.
 *  2. Rate limit per client IP: 429 with Retry-After (see createRateLimiter).
 *  3. Origin: only the site's own origins (see allowedOrigins): otherwise 403.
 *  4. Content type: JSON or urlencoded form only: otherwise 415.
 *  5. Body size: over MAX_BODY bytes is 413.
 *  6. Shape: unparseable bodies, unknown or repeated fields and non-text values are 400.
 *  7. Honeypot: a filled "website" field gets a fake success and nothing is sent.
 *  8. Field rules (validate): 422 with a message per field.
 *  9. No provider key: 503 "not open yet". Otherwise the provider call, with a timeout.
 *
 * Logging: one line per request with the outcome and status code only. Emails, names,
 * ZIP codes, roles, IP addresses and the key are never logged.
 *
 * Double opt-in (Buttondown): a subscriber created through the API is "unactivated"
 * and gets Buttondown's confirmation email; they become "regular" only after clicking
 * its link. Buttondown can't switch this off newsletter-wide; only sending
 * `type: "regular"` per subscriber skips it, so this code never sends a `type`. The
 * success message therefore asks people to check their email rather than saying they
 * are subscribed. What the owner must set up is in PLAN.md (open questions, email provider).
 */

export const ROLES = ['Donor', 'Nonprofit', 'Volunteer', 'Partner or funder'] as const;

/** The only fields the form sends. "website" is the honeypot. */
export const ALLOWED_FIELDS = ['name', 'email', 'zip', 'role', 'website'] as const;

/** Largest accepted request body, in bytes. The real form sends well under 1 KB. */
export const MAX_BODY = 10_000;

/** Rate limit: at most this many POSTs per client IP per window. */
export const RATE_LIMIT = { limit: 5, windowMs: 10 * 60 * 1000 } as const;

/** How long the provider call may take before the visitor gets the generic error. */
export const PROVIDER_TIMEOUT_MS = 8000;

export interface WaitlistEntry {
  name: string;
  email: string;
  zip: string;
  role: string;
}

export type FieldErrors = Partial<Record<'name' | 'email' | 'zip' | 'role', string>>;

export type Outcome = 'joined' | 'invalid' | 'offline' | 'error';

export interface WaitlistEnv {
  WAITLIST_PROVIDER?: string;
  WAITLIST_API_KEY?: string;
  /** The site's public URL (set by the owner once the domain exists). */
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
  /** The client's IP address (see clientIp), used only as the rate-limit key. */
  clientIp?: string;
}

export interface WaitlistResponse {
  status: number;
  headers: Record<string, string>;
  body: string;
}

type FetchLike = (
  url: string,
  init: { method: string; headers: Record<string, string>; body: string; signal?: AbortSignal },
) => Promise<{ status: number; text(): Promise<string> }>;

export interface HandlerOptions {
  /** The provider call. Defaults to the global fetch; tests pass a fake. */
  fetch?: FetchLike;
  /** Defaults to one limiter shared by every request this instance handles. */
  limiter?: RateLimiter;
  timeoutMs?: number;
  /** Receives one line per request: outcome and status code only. */
  log?: (line: string) => void;
}

/**
 * True only when a supported provider and its key are both set. The page reads this at
 * build time to show the "signups aren't open yet" notice, so a redeploy is needed
 * after the owner adds the key in Vercel. Only the boolean reaches the page, never the key.
 */
export function isWaitlistLive(env: WaitlistEnv): boolean {
  const provider = (env.WAITLIST_PROVIDER || '').trim().toLowerCase();
  return provider === 'buttondown' && (env.WAITLIST_API_KEY || '').trim() !== '';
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
  429: 'Too many signup attempts. Please wait a few minutes, then try again.',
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

// ---- Rate limit ----

export interface RateLimiter {
  /** Records one request for `key`. Returns 0 if allowed, or the seconds to wait. */
  hit(key: string): number;
}

/**
 * Sliding-window limit kept in this process's memory. On Vercel each function
 * instance has its own memory, and instances start and stop freely, so this only slows
 * down one client hammering one warm instance. The real protection is a Vercel Firewall
 * rate-limit rule on /api/waitlist/, which the owner sets up (PLAN.md).
 */
export function createRateLimiter(
  { limit = RATE_LIMIT.limit, windowMs = RATE_LIMIT.windowMs, maxKeys = 10_000, now = () => Date.now() } = {},
): RateLimiter {
  const hits = new Map<string, number[]>();
  return {
    hit(key) {
      const t = now();
      const recent = (hits.get(key) || []).filter((h) => h > t - windowMs);
      if (recent.length >= limit) {
        hits.set(key, recent);
        return Math.max(1, Math.ceil((recent[0] + windowMs - t) / 1000));
      }
      recent.push(t);
      hits.delete(key); // re-insert so the Map's order stays oldest-first
      hits.set(key, recent);
      // Bound memory: drop expired keys, then the least recently seen ones.
      if (hits.size > maxKeys) {
        for (const [k, v] of hits) if (v[v.length - 1] <= t - windowMs) hits.delete(k);
        for (const k of hits.keys()) {
          if (hits.size <= maxKeys) break;
          hits.delete(k);
        }
      }
      return 0;
    },
  };
}

const sharedLimiter = /* @__PURE__ */ createRateLimiter();

/**
 * The client IP as Vercel reports it: the first address in X-Forwarded-For, else
 * X-Real-IP. Vercel overwrites both with the real client address, so visitors can't
 * spoof them there. Used only as the rate-limit key; never stored, logged or sent on.
 */
export function clientIp(get: (name: string) => string | null | undefined): string {
  const fwd = (get('x-forwarded-for') || '').split(',')[0].trim();
  return fwd || (get('x-real-ip') || '').trim();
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

// ---- Provider ----

/** Sends one subscriber to Buttondown. Only called when the owner has configured a key. */
async function sendToButtondown(entry: WaitlistEntry, apiKey: string, fetchImpl: FetchLike, timeoutMs: number): Promise<'joined' | 'error'> {
  const res = await fetchImpl('https://api.buttondown.com/v1/subscribers', {
    method: 'POST',
    headers: { Authorization: `Token ${apiKey}`, 'Content-Type': 'application/json' },
    // No `type` on purpose: Buttondown then sends its confirmation email (double opt-in).
    body: JSON.stringify({
      email_address: entry.email,
      tags: [entry.role],
      metadata: { name: entry.name, zip: entry.zip, role: entry.role, source: 'website waitlist' },
    }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (res.status >= 200 && res.status < 300) return 'joined';
  // Already subscribed: treat as success, and don't reveal whether an address is on the list.
  if (res.status === 400 && /already/i.test(await res.text())) return 'joined';
  return 'error';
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
  log(`waitlist: ${outcome} ${res.status}`);
  return res;
}

async function decide(req: WaitlistRequest, env: WaitlistEnv, opts: HandlerOptions): Promise<WaitlistResponse> {
  const wantsJson = req.accept.includes('application/json');
  if (req.method !== 'POST') return refuse(405, false, { allow: 'POST' });

  const wait = (opts.limiter || sharedLimiter).hit(req.clientIp || 'unknown');
  if (wait) return refuse(429, wantsJson, { 'retry-after': String(wait) });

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

  if (!isWaitlistLive(env)) return respond('offline', wantsJson);
  const key = (env.WAITLIST_API_KEY || '').trim();

  try {
    const fetchImpl = opts.fetch || (fetch as unknown as FetchLike);
    return respond(await sendToButtondown(entry, key, fetchImpl, opts.timeoutMs ?? PROVIDER_TIMEOUT_MS), wantsJson);
  } catch {
    // Network failure or timeout. The error itself is not passed on or logged.
    return respond('error', wantsJson);
  }
}
