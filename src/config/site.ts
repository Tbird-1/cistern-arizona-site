/**
 * Site-wide settings, and every fact the owner hasn't given us yet (decision D12).
 *
 * DONATIONS_ENABLED must stay false until the board confirms Cistern Arizona is a
 * registered 501(c)(3) (CLAUDE.md, "Legal status rule"). The gate script
 * scripts/gate/check-built.mjs fails the build check if it is true, and there is
 * deliberately no environment-variable override: turning donations on is a
 * reviewed code change, not a dashboard toggle.
 */
export const DONATIONS_ENABLED = false as const;

export const SITE_NAME = 'Cistern Arizona';

/**
 * The site's public address, with no path and no trailing slash. This is the one place to change when
 * the real domain is ready: the canonical links, Open Graph URLs, sitemap, robots.txt, security.txt,
 * the structured data and the waitlist's origin check all follow it.
 * Until then it is a clearly fake host, so nothing looks live by accident; `npm run prelaunch` fails
 * while it ends in ".example" or ".vercel.app".
 */
export const SITE_URL = 'https://cistern-arizona.example';

/** The in-formation notice, verbatim from both drafts. Rendered in every footer. */
export const LEGAL_NOTICE =
  'Cistern Arizona is a nonprofit in formation and is not yet a registered 501(c)(3). We are not accepting donations, and no gift is tax-deductible yet.';

export const COPYRIGHT_YEAR = 2026;

/*
 * Missing facts. Each is filled in by replacing `null` with the real value on its one line.
 * Until then the page shows a bracketed marker such as "[contact email]" (components/Fact.astro),
 * and the gate lists it as a warning (a failure with PLACEHOLDERS_STRICT=1, right before launch).
 * The values are written by hand here, never read from the environment, and are never secrets.
 */

/** Public contact address, e.g. 'hello@example.org'. Rendered as a mailto link once set. */
export const CONTACT_EMAIL: string | null = null;

/** The waitlist's email service by name as people read it in the Privacy text, e.g. 'Buttondown'. (The service the code talks to is the EMAIL_PROVIDER environment variable, a different thing.) */
export const EMAIL_PROVIDER_NAME: string | null = null;

/** How long waitlist details are kept, as a phrase that follows "for", e.g. 'as long as you stay subscribed'. */
export const RETENTION_PERIOD: string | null = null;

/** The year of the Census data behind the Index test run, e.g. '2023'. */
export const DATA_YEAR: string | null = null;

export interface Placeholder {
  /** The export above that holds the value. */
  name: string;
  /** Shown in brackets while the value is missing. */
  marker: string;
  value: string | null;
  /** Where it appears on the site, for the owner's list. */
  usedIn: string;
}

/** Every missing fact. The gate reads this list (not the page text) for its placeholder inventory. */
export const PLACEHOLDERS: readonly Placeholder[] = [
  { name: 'CONTACT_EMAIL', marker: 'contact email', value: CONTACT_EMAIL, usedIn: 'Footer, contact line (every page); /.well-known/security.txt; SECURITY.md' },
  { name: 'EMAIL_PROVIDER_NAME', marker: 'email provider', value: EMAIL_PROVIDER_NAME, usedIn: 'Footer, Privacy section (every page)' },
  { name: 'RETENTION_PERIOD', marker: 'retention period', value: RETENTION_PERIOD, usedIn: 'Footer, Privacy section (every page)' },
  { name: 'DATA_YEAR', marker: 'data year', value: DATA_YEAR, usedIn: 'The Index, source line under the county table' },
];

export type PlaceholderName = 'CONTACT_EMAIL' | 'EMAIL_PROVIDER_NAME' | 'RETENTION_PERIOD' | 'DATA_YEAR';

export function placeholder(name: PlaceholderName): Placeholder {
  const p = PLACEHOLDERS.find((x) => x.name === name);
  if (!p) throw new Error(`src/config/site.ts: no placeholder named ${name}`);
  return p;
}
