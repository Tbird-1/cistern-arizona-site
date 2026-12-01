# Security

## Reporting a problem

If you find a security problem with this site, please email the contact address in
`src/config/site.ts` (`CONTACT_EMAIL`). Until it is filled in, the site shows it as
`[contact email]`; in the meantime, use GitHub's **Report a vulnerability** button on
this repository's **Security** tab, which keeps the report private.

Please don't open a public issue for a security problem. We'll reply as soon as we can.

## Scope

- The site at https://cistern-arizona-site.vercel.app and its future domain.
- The waitlist function at `/api/waitlist/`.

The site sets no cookies and has no analytics or third-party scripts. The waitlist stores
nothing until an email service is connected, and API keys live only in Vercel's
environment variables.

A machine-readable version is at `/.well-known/security.txt`.
