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
 */

export const ROLES = ['Donor', 'Nonprofit', 'Volunteer', 'Partner or funder'] as const;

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
}

export interface WaitlistRequest {
  method: string;
  contentType: string;
  accept: string;
  body: string;
}

export interface WaitlistResponse {
  status: number;
  headers: Record<string, string>;
  body: string;
}

type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body: string; signal?: AbortSignal }) => Promise<{ status: number; text(): Promise<string> }>;

/** Messages shown under fields. Shared with the browser script so both paths say the same thing. */
/**
 * True only when a supported provider and its key are both set. The page reads this at
 * build time to show the "signups aren't open yet" notice, so a redeploy is needed
 * after the owner adds the key in Vercel. Only the boolean reaches the page, never the key.
 */
export function isWaitlistLive(env: WaitlistEnv): boolean {
  const provider = (env.WAITLIST_PROVIDER || '').trim().toLowerCase();
  return provider === 'buttondown' && (env.WAITLIST_API_KEY || '').trim() !== '';
}

export const MESSAGES = {
  email: 'Enter an email address, like name@example.com.',
  zip: 'Enter a 5-digit ZIP code, or leave it blank.',
  role: 'Choose one of the options.',
  name: 'Keep your name under 100 characters.',
} as const;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MAX_BODY = 10_000;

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
  if (entry.name.length > 100) errors.name = MESSAGES.name;
  return { entry, errors };
}

function parseBody(contentType: string, body: string): Record<string, unknown> | null {
  if (body.length > MAX_BODY) return null;
  try {
    if (contentType.includes('application/json')) {
      const v = JSON.parse(body);
      return v && typeof v === 'object' && !Array.isArray(v) ? v : null;
    }
    if (contentType.includes('application/x-www-form-urlencoded')) {
      return Object.fromEntries(new URLSearchParams(body));
    }
  } catch {
    return null;
  }
  return null;
}

/** Sends one subscriber to Buttondown. Only called when the owner has configured a key. */
async function sendToButtondown(entry: WaitlistEntry, apiKey: string, fetchImpl: FetchLike): Promise<'joined' | 'error'> {
  const res = await fetchImpl('https://api.buttondown.com/v1/subscribers', {
    method: 'POST',
    headers: { Authorization: `Token ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email_address: entry.email,
      tags: [entry.role],
      metadata: { name: entry.name, zip: entry.zip, role: entry.role, source: 'website waitlist' },
    }),
    signal: AbortSignal.timeout(8000),
  });
  if (res.status >= 200 && res.status < 300) return 'joined';
  // Already subscribed: treat as success, and don't reveal whether an address is on the list.
  if (res.status === 400 && /already/i.test(await res.text())) return 'joined';
  return 'error';
}

function respond(outcome: Outcome, wantsJson: boolean, errors: FieldErrors = {}): WaitlistResponse {
  const codes: Record<Outcome, number> = { joined: 200, invalid: 422, offline: 503, error: 502 };
  if (wantsJson) {
    return {
      status: codes[outcome],
      headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
      body: JSON.stringify({ outcome, errors }),
    };
  }
  const fragment = { joined: 'joined', invalid: 'waitlist-error', error: 'waitlist-error', offline: 'waitlist-offline' }[outcome];
  return { status: 303, headers: { location: `/#${fragment}`, 'cache-control': 'no-store' }, body: '' };
}

export async function handleWaitlist(
  req: WaitlistRequest,
  env: WaitlistEnv,
  fetchImpl: FetchLike = fetch as unknown as FetchLike,
): Promise<WaitlistResponse> {
  const wantsJson = req.accept.includes('application/json');
  if (req.method !== 'POST') {
    return { status: 405, headers: { allow: 'POST', 'content-type': 'text/plain; charset=utf-8' }, body: 'Method not allowed' };
  }
  const input = parseBody(req.contentType, req.body);
  if (!input) return respond('invalid', wantsJson, { email: MESSAGES.email });

  // Hidden field that people never see or fill; bots often do. Pretend it worked, send nothing.
  if (typeof input.website === 'string' && input.website.trim() !== '') return respond('joined', wantsJson);

  const { entry, errors } = validate(input);
  if (Object.keys(errors).length) return respond('invalid', wantsJson, errors);

  if (!isWaitlistLive(env)) return respond('offline', wantsJson);
  const key = (env.WAITLIST_API_KEY || '').trim();

  try {
    return respond(await sendToButtondown(entry, key, fetchImpl), wantsJson);
  } catch {
    return respond('error', wantsJson);
  }
}
