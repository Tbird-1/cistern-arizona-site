# Cistern Arizona website

Cistern Arizona is a nonprofit **in formation**: one giving fund for the whole state,
granted to vetted Arizona nonprofits by need. This repository is its single-page website
(plus a 404). It is **not** a registered 501(c)(3) yet, so the site must never accept
donations or call gifts tax-deductible (see `CLAUDE.md`).

## Run it locally

Requires Node 22.18 or later (see `.nvmrc` and `engines` in `package.json`).

```sh
npm ci
npm run dev        # development server at http://localhost:4321
npm run build      # production build into dist/ and .vercel/output/
npm run serve      # serve the build with a local copy of Vercel's routing and headers
```

## Checks

- `npm run gate`: the full local quality gate (build, contrast, style rules, unit tests,
  security headers, axe at 4 widths × 2 themes, keyboard, no-JS, layout shift, Lighthouse
  mobile). Results go to `gate-report/`.
- `npm run ci`: the quick checks without a browser (build, typecheck, lint, unit tests, built
  HTML, placeholder warnings). GitHub Actions runs these and then the full `npm run gate`; all
  of them must pass, and unfilled facts only warn.
- `npm test`: unit tests for the waitlist function (with a fake email service) and the
  Index calculation, plus `npm run data:check`.
- `npm run data:check`: the Index numbers on the page obey the published method.
- `npm run prelaunch`: lists every unfilled fact and leftover to-do note; fails until none remain.

## Deploys

GitHub → Vercel. Every branch gets a preview deployment (behind Vercel's login). Merging
to `main`, always as a squash merge, deploys production. Security headers are set in
`vercel.json`.

## Environment variables

Listed in `.env.example`, names only. Real values are set in Vercel, never in the repo.

| Variable | Purpose |
|---|---|
| `EMAIL_PROVIDER` | Which email service takes waitlist signups. `buttondown` is the one built (and the recommended one). Empty means signups aren't open. |
| `EMAIL_API_KEY` | That service's API key. Secret. Only ever set in Vercel. |

The site's public address is not a variable: it is `SITE_URL` in `src/config/site.ts`.
Canonical links, Open Graph URLs, the sitemap, `robots.txt`, `security.txt`, the structured
data and the waitlist's origin check all follow that one line.

## The waitlist

The form posts to `/api/waitlist/`, the site's only server function. It checks the request,
then hands the signup to the email service named by `EMAIL_PROVIDER` (see
`src/lib/email-provider.ts`; Buttondown is built). The service sends its own confirmation
email (double opt-in), and the site stores nothing itself. With no provider or no key the
function stores nothing and the form says signups aren't open yet.

Adding another service (for example Mailchimp) means writing one object that fits the
`EmailProvider` interface, adding it to `PROVIDERS`, and testing it in
`scripts/gate/waitlist-unit.mjs` with a fake `fetch`.

## Before launch: the steps only the owner can do

In this order:

1. **Email account and key.** Create the Buttondown account. In Buttondown, create the four
   tags (Donor, Nonprofit, Volunteer, Partner or funder) or use a plan that allows new tags,
   leave its confirmation email on and check the email's wording.
2. **Domain.** Vercel → Settings → Domains → Add. Redirect `www` or the bare domain to the other.
3. **Fill the facts in `src/config/site.ts`**, one line each: `SITE_URL` (the real domain),
   `CONTACT_EMAIL`, `EMAIL_PROVIDER_NAME`, `RETENTION_PERIOD`, `DATA_YEAR`.
   Commit and merge to `main` (CI must pass): a redeploy only rebuilds what's merged.
   The build fails if signups are on while `CONTACT_EMAIL`, `EMAIL_PROVIDER_NAME` or
   `RETENTION_PERIOD` is missing, so do this before adding the key.
4. **Add the key in Vercel.** Project → Settings → Environment Variables: add
   `EMAIL_PROVIDER` = `buttondown` and `EMAIL_API_KEY` = the key, for Production (and
   Preview if you want to test there). Never paste the key into chat or the repo.
5. **Redeploy** so the page drops its "not open yet" notice: Deployments → latest → ⋯ → Redeploy.
6. **Run `npm run prelaunch`.** It lists anything still unsettled and exits non-zero until the
   list is empty.
7. **Vercel Firewall rate limit** on `POST /api/waitlist/` (steps in `PLAN.md`, section 11).
8. **Go live:** check the production page and its headers, then submit a test signup
   with an address you own.

`PLAN.md` section 11 has the exact click paths, including the GitHub settings.

## Placeholders

Every fact that isn't known yet (contact email, email provider name, retention period, data
year) lives in `src/config/site.ts`, and is filled in by changing one line there. The gate
and CI list the unfilled ones as warnings, and `npm run prelaunch` fails while any remain.

## Plan and rules

`CLAUDE.md` holds the project rules; `PLAN.md` holds the stage plan, owner decisions and
open questions.
