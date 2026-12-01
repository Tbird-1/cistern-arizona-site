/**
 * Site-wide settings.
 *
 * DONATIONS_ENABLED must stay false until the board confirms Cistern Arizona is a
 * registered 501(c)(3) (CLAUDE.md, "Legal status rule"). The gate script
 * scripts/gate/check-built.mjs fails the build check if it is true, and there is
 * deliberately no environment-variable override: turning donations on is a
 * reviewed code change, not a dashboard toggle.
 */
export const DONATIONS_ENABLED = false as const;

export const SITE_NAME = 'Cistern Arizona';

/** The in-formation notice, verbatim from both drafts. Rendered in every footer. */
export const LEGAL_NOTICE =
  'Cistern Arizona is a nonprofit in formation and is not yet a registered 501(c)(3). We are not accepting donations, and no gift is tax-deductible yet.';

/** Drafts show "[YOUR EMAIL]"; owner fills this before launch. */
export const CONTACT_EMAIL = '[PLACEHOLDER: contact email]';

export const COPYRIGHT_YEAR = 2026;
