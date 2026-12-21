/**
 * The email service behind the waitlist, as a small interface (plain TypeScript, no Astro imports).
 * The waitlist handler (waitlist.ts) knows nothing about any one service: it asks resolveProvider()
 * for the one the owner picked with the EMAIL_PROVIDER variable, and calls subscribe().
 *
 * To add a service (for example Mailchimp): write an object with the EmailProvider shape below, add
 * it to PROVIDERS, and add a unit test with a fake fetch in scripts/gate/waitlist-unit.mjs.
 * Rules for every adapter:
 *  - Double opt-in: the person must confirm by email before they count (never skip the confirmation).
 *  - Store nothing here: the service holds the data, not this site.
 *  - Never log or return the key, the address or the response body.
 *  - Answer 'duplicate' for an address already on the list. The visitor sees the same message as for
 *    a new signup, so the form can't be used to find out who is subscribed.
 */

export const ROLES = ['Donor', 'Nonprofit', 'Volunteer', 'Partner or funder'] as const;

export interface WaitlistEntry {
  name: string;
  email: string;
  zip: string;
  role: string;
}

/** A number is a failure: the HTTP status the provider answered with. */
export type SubscribeResult = 'joined' | 'duplicate' | number;

export type FetchLike = (
  url: string,
  init: { method: string; headers: Record<string, string>; body: string; signal?: AbortSignal },
) => Promise<{ status: number; text(): Promise<string> }>;

export interface EmailProvider {
  /** The value of EMAIL_PROVIDER that selects it (lower case). */
  id: string;
  /** The name as it appears to people, e.g. in the Privacy text. */
  label: string;
  subscribe(entry: WaitlistEntry, apiKey: string, fetchImpl: FetchLike, timeoutMs: number): Promise<SubscribeResult>;
}

/** Buttondown (the recommended service). A subscriber created through its API is "unactivated" and
 * gets Buttondown's confirmation email; they become "regular" only after clicking the link. Sending
 * `type: "regular"` would skip that, so this adapter never sends a `type`. */
export const buttondown: EmailProvider = {
  id: 'buttondown',
  label: 'Buttondown',
  async subscribe(entry, apiKey, fetchImpl, timeoutMs) {
    const res = await fetchImpl('https://api.buttondown.com/v1/subscribers', {
      method: 'POST',
      headers: { Authorization: `Token ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email_address: entry.email,
        tags: [entry.role],
        metadata: { name: entry.name, zip: entry.zip, role: entry.role, source: 'website waitlist' },
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (res.status >= 200 && res.status < 300) return 'joined';
    // Already subscribed: Buttondown answers 400 (or 409) saying the address exists.
    if ((res.status === 400 || res.status === 409) && /already|exists/i.test(await res.text())) return 'duplicate';
    return res.status;
  },
};

export const PROVIDERS: Readonly<Record<string, EmailProvider>> = { [buttondown.id]: buttondown };

export interface ProviderEnv {
  EMAIL_PROVIDER?: string;
  EMAIL_API_KEY?: string;
}

/** The chosen provider and its key, or null when either is missing or the name isn't supported. */
export function resolveProvider(env: ProviderEnv): { provider: EmailProvider; apiKey: string } | null {
  const id = (env.EMAIL_PROVIDER || '').trim().toLowerCase();
  const apiKey = (env.EMAIL_API_KEY || '').trim();
  const provider = Object.hasOwn(PROVIDERS, id) ? PROVIDERS[id] : undefined;
  return provider && apiKey ? { provider, apiKey } : null;
}
