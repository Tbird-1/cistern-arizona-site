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
- `npm run ci`: what GitHub Actions runs on every pull request (build, typecheck, lint,
  unit tests and a placeholder warning, plus Lighthouse, axe and link checks as warnings).

## Deploys

GitHub → Vercel. Every branch gets a preview deployment (behind Vercel's login). Merging
to `main`, always as a squash merge, deploys production. Security headers are set in
`vercel.json`.

## Environment variables

Listed in `.env.example`, names only. Real values are set in Vercel, never in the repo.

| Variable | Purpose |
|---|---|
| `SITE_URL` | The public domain: canonical links, sitemap, robots.txt, security.txt and the waitlist's origin check. |
| `WAITLIST_PROVIDER` | The email service (`buttondown` is the only one wired so far). Empty means signups aren't open. |
| `WAITLIST_API_KEY` | The email service's API key. Secret. |

## Placeholders

Every fact that isn't known yet (contact email, email provider, retention period, data
year) lives in `src/config/site.ts`, and is filled in by changing one line there. The
gate and CI list the unfilled ones as warnings.

## Plan and rules

`CLAUDE.md` holds the project rules; `PLAN.md` holds the stage plan, owner decisions and
open questions.
