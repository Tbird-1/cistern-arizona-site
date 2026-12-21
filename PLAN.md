# Cistern Arizona website: build plan

**v3 (2026-11-30): the site is now a single page. Approved by the owner, with Q1–Q3 accepted as recommended** (sticky header, a compact "Join" button in the phone header, and the Q3 commitment wording).
**Source of truth:** `CLAUDE.md`. If CLAUDE.md and this plan ever disagree, CLAUDE.md wins.
**Review:** an independent critic checked this version against the owner's brief. It found 1 blocker and 10 other issues, and all are addressed below.

**Superseded:** the earlier 8-stage, multi-page plan. Future stages must not bring back routes, sub-pages, a map or page transitions.

## 1. Where things stand (updated 2026-12-01, end of the autonomous run)

**Start here next session:** Stages 1–6 are merged and live at https://cistern-arizona-site.vercel.app. What's left is the owner's list in §11 (follow the **launch order** at the top of it), then `npm run prelaunch`, then go live. Stage 5 (§7) is what remains of launch: no code is waiting on anyone but the owner.

**Done:**
- **Stage 1** (foundation): PR #1.
- **Stage 2** (the single page and the 404): PR #2.
- **Stage 3** (design polish): PR #3, squashed to `f68cf4e`.
  - a soft blue / deep navy palette, every color from tokens
  - one 6 px radius, no shadows
  - plainer copy, at one text for every width (D11)
  - the "011" step numbers fixed (caused by the D5 copy pairs)
  - placeholders moved to `src/config/site.ts`
  - new favicon, icons and share image
- **Stage 4** (security and cleanup): PR #4, squashed to `5b7107c`.
  - CSP and security headers, served from `vercel.json` and the build output; no inline scripts or styles
  - the waitlist function checks method, Origin, content type, size, fields, honeypot and a provider timeout, with 96 unit checks
  - double opt-in wording
  - `robots.txt`, `security.txt`, `SECURITY.md`, Dependabot, a README
  - CI on every PR
- **Checked on production after each merge:** pages, 404 and assets; all 8 security headers on pages, the 404 and the function; the function answers 503 "not open yet" to its own origin, 403 to other origins and 405 to GET; no cookies; no console errors under the CSP; the theme toggle persists.
- **CI** (`.github/workflows/ci.yml`):
  - **blocking:** build, typecheck, lint, unit tests, built-HTML legal check
  - **warnings only:** placeholders, plus the browser gate (links, axe, security headers, Lighthouse desktop)
  - **last run on PR #4:** everything green; Lighthouse desktop 100/100/100/100 on `/`
- **Secret scan of the full history** (54 commits, every branch): nothing found. **`npm audit`:** 0 vulnerabilities.

**Stage 5, Part A (PR #5) and Stage 6 (QA, PR #6), done in the autonomous run (§12, §13):**
- the Index calculation in one function with tests and `npm run data:check`; the $500 minimum on the page
- the waitlist behind an email-provider interface (Buttondown built); `EMAIL_PROVIDER` / `EMAIL_API_KEY`
- one `SITE_URL` in `src/config/site.ts`; `npm run prelaunch`
- a claims review, with unproven statements reworded as commitments
- responsive, accessibility, performance and share/search checks; the browser gate (axe, links, responsive, Lighthouse mobile and desktop) is **blocking in CI**; the placeholder check stays warning-only
- type-checking and linting for `.astro` and TypeScript files

**Not done or limited, by decision or tooling:**
- **No rate limiting in code** (owner decision 2026-12-01). The owner adds a Vercel Firewall rule (§11).
- **Two TypeScript versions, on purpose.** `typescript` is 6.0.3 because `@astrojs/check` and `typescript-eslint` don't support 7 yet; the project's own `tsc` is TypeScript 7, installed as `typescript7`. When those tools support 7, make `typescript` 7 again and drop `typescript7`. `tar` is overridden to `^8.0.4` (an advisory in the Vercel adapter's dependency tree); drop that override once the adapter updates.
- **Branch previews can't be tested by Claude** (Vercel login). Merges rely on the Vercel check, CI, the local gate, and a production check right after.

**Open questions for the owner** (no values requested in chat; fill them in `src/config/site.ts` or Vercel):
1. **Email provider:** Buttondown or Mailchimp? It's undecided as of 2026-11-30.
   - Only Buttondown is built (`src/lib/email-provider.ts`). Mailchimp would need a new `EmailProvider` object, plus the audience ID as an environment variable.
   - Until a provider and its key are set in Vercel and the site is **redeployed**, the form shows "Signups aren't open yet".
   - **Double opt-in (Stage 4):** every signup must be confirmed by email before it counts.
     - **Buttondown:** this is already its default. A subscriber created through the API starts as "unactivated" and gets Buttondown's confirmation email, and becomes "regular" only after clicking the link. It can't be switched off newsletter-wide; only an API call that sends `type: "regular"` skips it, and `src/lib/waitlist.ts` never sends a `type` (the unit test checks this). The owner should: (a) leave confirmation on and review the confirmation email's wording in Buttondown's settings; (b) create the four role tags (Donor, Nonprofit, Volunteer, Partner or funder) in Buttondown first, or be on a plan with tags, because Buttondown refuses API calls that would create a new tag on plans without tags (the form would then show its general error); (c) decide whether to pass the visitor's IP to Buttondown (`ip_address`), which Buttondown suggests for its spam firewall. It is **not** sent now, because the Privacy text doesn't mention it; sending it means updating that text first.
     - **Mailchimp (if chosen):** the new provider branch must add members with `status: "pending"` (never `"subscribed"`), which makes Mailchimp send its confirmation email. The owner turns on "Enable double opt-in" for the audience as well.
     - The success message now asks people to confirm by email instead of saying they're on the list, and the gate checks that.
   - **Rate limiting:** by owner decision (2026-12-01), the site doesn't rate-limit in code; it adds no store or backend service. **The owner will set up a Vercel Firewall rule** instead: Project → Firewall → Configure → New rule. If Request Path equals `/api/waitlist/` and the method is POST, then Rate Limit (fixed window, 60 s, 5 requests, keyed by IP), action Deny or Challenge. Check in the dashboard that the plan in use includes rate-limit rules; Claude can't see the Vercel dashboard.
   - **Allowed origins:** the function accepts POSTs only from `SITE_URL`'s origin and the Vercel deployment URLs (`VERCEL_URL`, `VERCEL_BRANCH_URL`, `VERCEL_PROJECT_PRODUCTION_URL`). Those come from Vercel's "Automatically expose System Environment Variables" setting, which is on by default and must stay on. Once a custom domain exists, change `SITE_URL` in `src/config/site.ts` to it. If both `www` and the bare domain serve the site, redirect one to the other so the form always posts from `SITE_URL`.
2. **Contact email** for the footer, `security.txt` and `SECURITY.md`.
3. **Retention period** for waitlist data, for the Privacy text.
4. **Data year** for the Index source note.
5. **Domain**, which sets `SITE_URL`.
6. **Copy review:** Stage 3 changed some wording. The full old → new list is in PR #3. Two titles to confirm or revert: "Open records" (was "Every dollar shown") and "Be among the first to give" (was "Be first to give.").
7. ~~**Lint coverage.**~~ Resolved in Stage 6: `typescript` is pinned to 6.0.3 for the tools and `typescript7` keeps TypeScript 7 for `tsc` (see "Not done or limited"). Nothing to decide unless you'd rather not carry two versions.
8. **Raw Index inputs.** To recompute the Index from scratch (not just apply the minimum to the recorded amounts), the build needs each county's four measures (poverty, child poverty, persistent poverty, rural) and the weights behind the 90% share. They aren't in `data/index-v0.1.json`, and the site doesn't invent them. Until they're supplied, the page uses the recorded pre-minimum amounts.

## 2. Owner decisions in force

| | Decision |
|---|---|
| D1 | The waitlist posts to one Vercel server function. It must work with no email service connected; you add the key in Vercel before launch. |
| D2 | Vercel only. Analytics, Speed Insights and the toolbar stay off. |
| D3 | Node 22 and the approved dependencies. Ask before adding any other. |
| D4 | The email provider is **undecided: Buttondown or Mailchimp** (owner, 2026-11-30). I won't create an account or a key; placeholders are fine. Until it's chosen, the form says signups aren't open yet. |
| D5 | ~~Phone-draft copy on small screens.~~ **Retired 2026-12-01:** one text at every width (D11). |
| D6 | The two promises that can't be backed up yet are worded as commitments: "We'll publish our AI instructions" and "Every grant will be listed in a public ledger." |
| D7 | Squash and merge, one PR per stage. **Changed 2026-11-30:** I may merge my own PR once the build and gate pass and the Vercel preview deployment is ready, then I check production. |
| D8 | One scrolling page plus a 404. No `/index`, `/method` or `/about` pages, no privacy page, no county map, no page transitions. |
| D9 | The nav label is "Our promises" at every width, including the phone menu. Your brief overrides the drafts' "Principles" and "What we promise" here. The section heading keeps the drafts' wording, "What we promise". |
| D10 | **Design (2026-12-01):** soft blue / deep navy palette, one 6 px radius, thin borders instead of shadows, no hover lift. CLAUDE.md's design system was rewritten to match. Layout, sections, their order, the header behavior and the theme toggle don't change; any structural change needs the owner's OK first. |
| D11 | **Copy (2026-12-01):** one sentence at every width; plainer, calmer wording with the same meaning; every changed sentence is listed old → new in the PR. |
| D12 | **Placeholders (2026-12-01):** they all live in `src/config/site.ts` and render as `[contact email]`-style markers. CI warns about them for now and fails on them right before launch. Don't ask the owner for the real values. |
| D13 | **Dev tools approved (2026-12-01):** eslint, typescript-eslint, eslint-plugin-astro, prettier, prettier-plugin-astro, @astrojs/check, html-validate, linkinator. |

I'll never ask you to paste a key into chat.

## 3. Questions answered

Q1 (sticky header), Q2 (compact "Join" button on phones) and Q3 (the commitment wording) were all accepted as recommended and are built. The owner confirmed again on 2026-11-30 that unproven claims stay written as commitments: the AI instructions, the public ledger, "where every dollar went", and the open method. The current open questions are in §1.

## 4. Data facts (checked against `data/index-v0.1.json`)

- **Counties:** 15, sorted by severity.
- **Test pool:** the test allocations add up to exactly $100,000. Before the minimum is applied they add up to $100,001, a rounding difference in the source.
- **The $500 minimum:**
  - Greenlee rises from $171 to $500.
  - Every other county ends up 0.31% (Santa Cruz) to 0.39% (La Paz) below its pre-minimum amount.
  - That second point is my inference from the numbers. The site won't state it.
- **Draft bars:** they match the JSON rounded to whole numbers: Apache 100, Navajo 77, Santa Cruz 64, La Paz 48, Gila 45.

## 5. Stage 2: the single page (done: PR #2, kept as the spec for what was built)

Branch `stage/02-single-page`, created from `main`. One PR.

### 5.1 Page structure, in order

1. **Header**
   - **Contents:** logo, anchor links (How it works · The Index · Our promises), "Join the waitlist", and the theme toggle.
   - **Phones (under 600 px):**
     - The logo, the compact "Join" button (Q2), the theme toggle and the menu button, all at least 44 px.
     - The menu slides down from the top, built on `<dialog>`: dimmed backdrop, keyboard focus kept inside, closes with Escape, a backdrop tap or a link tap, and focus returns to the menu button.
   - **With JavaScript off:** the menu button is a link to `#site-nav`, a plain list of the three anchor links just under the header, hidden whenever JavaScript is available. The footer stays as specified.
   - **With JavaScript on:** a script turns the link into a `<button>` that opens the `<dialog>`.
2. **Hero** with the "Why Cistern?" card.
3. **How it works:** four cards on desktop, a numbered timeline on phones. Step 4 is reworded per Q3.
4. **The Index**
   - **Heading area:** the eyebrow "Index v0.1 · Food security · Test run", the heading, the intro paragraph, and the draft link (see below).
   - **Bar chart:** five bars generated from the JSON, each showing its number.
   - **Chart caption:** "Highest need scores, food security" on desktop, "Highest need scores" on phone.
   - **Chart note:**
     - desktop: "Test scores from U.S. Census poverty estimates. These are not live grants."
     - phone: "Test scores from U.S. Census poverty estimates. Not live grants."
   - **The "test run, not live grants" label means two approved pieces of text, both required:**
     - the eyebrow's "Test run"
     - the chart note's "not live grants"
   - **`<details>` "See all 15 counties"**
     - A table with these columns: County, Need score (0–100), Rural, and Test allocation.
     - Every number comes from the JSON at build time.
     - Its caption is new copy: "All 15 counties, Index v0.1 test run. Allocations are from a $100,000 test pool, not live grants."
   - **`<details>` "How the score works":** 4–5 sentences, using only facts from CLAUDE.md:
     - the four weights: 40% poverty, 30% child poverty, 15% persistent poverty, 15% rural
     - the 90% base pool shared by need, and the 10% rural set-aside
     - the $500 minimum grant
     - the news adjustment, capped at +10%
     - a person approves every AI flag, and a grants committee approves every grant
   - **The draft link**
     - Wording: "Read the full method and all 15 counties" on desktop, "Read the full method" on phone.
     - It points to `#index-details`, the heading above both `<details>`, never to content inside a closed one.
     - With JavaScript on, it also opens "How the score works", plus "See all 15 counties" on desktop.
5. **Our promises**
   - Nav label "Our promises", heading "What we promise".
   - The four cards. "Open method" and "Every dollar shown" use the exact text in Q3.
6. **Waitlist** (D1)
   - **Fields:** name, email, ZIP and role, as in the drafts. One form, with one set of IDs.
   - **Function:** an Astro endpoint at `src/pages/api/waitlist.ts` (`export const prerender = false`), so Vercel runs it as a server function.
   - **URL:** the form posts to `/api/waitlist/`, with the trailing slash. Without it, Vercel answers a slashless path with a 308 redirect.
   - **Code:** the logic lives in `src/lib/waitlist.ts`, plain TypeScript with no Astro imports. Both the endpoint and `scripts/serve.mjs` import it, which needs Node 22.18 or later (pinned in `engines`). So the local gate tests the same code Vercel runs.
   - **JavaScript off.** The form POST gets a `303` redirect to one of three fragments:
     - `/#joined` shows "You're on the list."
     - `/#waitlist-error` shows a general error with the form still visible.
     - `/#waitlist-offline` shows "not connected yet".

     The matching message is revealed with CSS `:target`, so no script is needed. Without JavaScript, the errors are general ones, not per-field.
   - **JavaScript on:**
     - Errors appear under each field, the button shows a loading state, and success uses the same markup as the no-JS path.
     - It reads JSON from the same endpoint, chosen by the `Accept` header.
   - **No provider key set:** the form stores nothing, sends nothing anywhere, and shows the "not connected yet" state.
7. **Footer**
   - The legal notice, word for word.
   - `Contact: [contact email]`, then `© 2026 Cistern Arizona` (the email comes from `src/config/site.ts`, D12).
   - **`<details>` "Privacy"** (new copy). It states:
     - what the waitlist stores (name, email, ZIP, role) and why
     - the provider (`[email provider]`)
     - how long it's kept (`[retention period]`)
     - that every email has an unsubscribe link
     - that the site sets no cookies, has no analytics or tracking, and keeps only the theme choice in the browser
8. **404 page:** short new copy with a link home, using the same layout.

### 5.2 One text at every width (D11, replaces D5)

- **One copy of the markup:** each section is built once, with a single `h1` and a single form, and no ID appears twice.
- **Every sentence is written once** and works from 360 px up; there are no phone and desktop versions of a sentence. (The D5 `.copy-wide` / `.copy-narrow` pairs were removed in Stage 3.)
- **Missing facts** come from `src/config/site.ts` and render as `[contact email]`-style markers (D12).
- **Text checks run on what the page actually renders** at each width, not on the raw HTML, so hidden text can't pass or fail a check.

### 5.3 Removing the old routes

- **Delete** `src/pages/index/`, along with the header's `/index/` link (it becomes `#index`).
- **Keep `trailingSlash: 'always'`.** It keeps one canonical URL per page and is what gives `/api/waitlist/` a predictable address. I'll rewrite the config comment so it no longer mentions `/index`.
- **After the change:** `/index` will 308 to `/index/`, which then returns a 404 with a link home. I'll check this locally and again on production after the merge.
- **Gate tests that visited `/index/`** (theme persistence and first paint) will use `/` and a reload instead.
- **Remove `mapshaper`** from `package.json` and the lockfile.

### 5.4 Motion

All of it is subtle and switched off when reduced motion is requested. The page works fully with JavaScript off.

- **Hero:** the lines fade up in sequence. The headline only moves; it isn't faded in from invisible.
- **Sections:** they rise as they come into view, and cards in a row are staggered. This uses CSS scroll-driven animation, and browsers without it show everything immediately.
- **Hover and press:** cards lift 4 px, buttons press to 0.97 scale, and nav links get a sliding underline.
- **Bars:** they fill in as they come into view.
- **Logo:** its water line rises once, on load.
- **Scrolling:** smooth scrolling to sections, each leaving room for the sticky header.
- **Nav indicator** (needs Q1): a small script using the browser's built-in intersection observer.
  - It marks the current section's link with `aria-current="true"`, which assistive tech reads as the current item rather than the current page.
  - It's shown in the desktop nav and in the open phone menu.
  - Without JavaScript there's no indicator.
- **Theme switch:** a smooth fade.

### 5.5 New copy you'll approve in the PR

- the Q3 rewordings
- the counties table caption
- the 4–5 method sentences
- the Privacy section
- the form's helper, error, loading and "not connected yet" messages
- the 404 text

Every new sentence is listed word for word in the PR.

### 5.6 Done when

- **Design:** the page follows both drafts, at 1440 px and 390 px.
- **Copy:** every sentence traces to a draft, to CLAUDE.md, or to the new-copy list.
- **First screen:** "Join the waitlist" is fully visible at **360×640, 390×844, 430×932 and 1440×900**.
  - The check runs with reduced motion, after the page has finished loading.
- **JavaScript off:** `<details>`, the no-JS menu link, the "Read the full method" link, and all three form outcomes work.
- **Gate:** the full gate passes.
- **PR contents:**
  - the Vercel preview link
  - full-page screenshots at 390 and 1440 px in both themes, taken with reduced motion so every section shows
  - the gate results table
  - the new-copy list
  - the placeholder list

## 6. Quality gate

**Kept from Stage 1:**
- Lighthouse mobile scores of 95+ in all four categories (median of 3 runs)
- axe-core with zero serious or critical issues at 360, 390, 430 and 1440 px, in both themes
- contrast
- zero layout shift with fonts delayed
- keyboard: no traps, everything reachable, and focus rings at least 3:1 against their background
- the page works with JavaScript off
- legal notice, donation wording, and no third-party requests
- secret scan, covering the working tree and the branch history

**New or changed in Stage 2:**
- **Phone sizes:** the phone checks use real phone height for each width: 360×640, 390×844, 430×932.
- **Orphan check:** it now covers every width from 320 px up.
- **First screen:** the "Join the waitlist" check above.
- **Data:** every number on the page matches the JSON.
- **Test-run labels:** the eyebrow contains "Test run", the chart note contains "not live grants", and the table caption contains both phrases. All are checked on the rendered text at both 390 and 1440 px.
- **Rendered text:** no rendered sentence appears twice at any width (this guards the copy pairs).
- **`<details>`:** they open and close with the keyboard, and with JavaScript off.
- **Phone menu:**
  - focus stays inside it
  - Escape closes it
  - focus returns to the menu button
  - the no-JS fallback link works
- **"Read the full method":** it lands on `#index-details` with JavaScript on and off.
- **Nav indicator:** after scrolling to each section, that section's link has `aria-current="true"`, and section headings aren't hidden under the sticky header.
- **Waitlist outcomes:** valid input, invalid email, and not connected, each with JavaScript on and off, tested through the local server.
  - The responses are checked: 303 with the right fragment, or JSON.
  - Nothing is stored and no third-party request is made.
- **Motion:** axe also runs with reduced motion, and again after every section has scrolled into view.
- **Old routes:** `/index` and `/index/` end at a 404 that links home, replacing the old redirect test.

**Review lanes:** a builder, a hostile reviewer for accessibility, mobile layout and performance, and a fact-checker. Each finding is verified independently before I act on it.

## 7. Stage 5: launch (after Stages 3 and 4)

_Stages 3 (design polish, PR #3) and 4 (security and CI, PR #4) are done; see §1._

Branch `stage/05-launch`. One PR. Claude merges it once the checks pass (D7).

- **The owner:**
  - chooses the email provider (Buttondown or Mailchimp)
  - adds its key in Vercel, and gives the domain for `SITE_URL` in `src/config/site.ts`
  - answers the other open questions in §1
- **Claude:**
  - adds Mailchimp support, if Mailchimp is chosen
  - fills in the placeholders the owner answers
  - applies any copy changes from the PR #3 review
  - runs CI with `PLACEHOLDERS_STRICT=1`, so any unfilled fact fails
  - makes the browser checks in CI blocking again, if the owner agrees
  - redeploys, so the "not open yet" notice clears once a key exists
  - re-runs Lighthouse and the browser checks against production
- **Gate addition:** when a provider is configured, check that the notice is gone and that a test signup reaches the provider. The owner approves a test address first.
- **Final report:**
  - the live link
  - the complete list of placeholders
  - the final scores
  - the three improvements Claude would make next

## 8. Dependencies

- **For the site:** Astro, the Vercel adapter, the sitemap integration, Fontsource and TypeScript 7.
- **For the gate and CI:** Playwright, axe-core, Lighthouse, ESLint, `@eslint/js`, `typescript-eslint`, `eslint-plugin-astro`, `@astrojs/check`.
- **Approved but not installed** (D13): prettier and prettier-plugin-astro (dropped from CI by the owner's narrowed scope); html-validate. linkinator was tried and removed because of audit advisories; `scripts/gate/links.mjs` replaces it.

## 9. Risks

| Risk | Plan |
|---|---|
| A sticky header (Q1) could cover the targets of anchor links. | `scroll-margin-top` is set to the header's height, and the gate checks that headings stay visible. |
| Text written twice (the retired D5 phone and desktop pairs). | Rule 5.2: one text at every width, plus a gate check that no sentence renders twice. |
| Branch previews are behind a login, so I can't test them. | The gate runs locally on the same handler code, and production is re-checked after each merge. A bypass secret is available if you want it. |
| An old `/index` link survives from the brief Stage 1 deploy. | It 404s with a link home. It was never shared. |

## 10. To fill in before launch

Each is one line in `src/config/site.ts`, except the two `EMAIL_` variables, which are set in Vercel. CI warns about the first four now, and fails on them with `PLACEHOLDERS_STRICT=1`; only `npm run prelaunch` checks `SITE_URL`.

| Fact | Where it shows | Where to set it |
|---|---|---|
| `CONTACT_EMAIL` | footer (every page), `/.well-known/security.txt`, `SECURITY.md` | `src/config/site.ts` |
| `EMAIL_PROVIDER_NAME` | Privacy section | `src/config/site.ts` |
| `RETENTION_PERIOD` | Privacy section | `src/config/site.ts` |
| `DATA_YEAR` | Index source line | `src/config/site.ts` |
| `SITE_URL` | canonical links, Open Graph URLs, sitemap, robots.txt, security.txt, structured data, the waitlist's origin check | `src/config/site.ts` (one line; no longer a Vercel variable) |
| `EMAIL_PROVIDER`, `EMAIL_API_KEY` | turns signups on (then redeploy) | Vercel → Settings → Environment Variables |

## 11. Settings only the owner can change

### Launch order

Do these in this order. Each step is described in the numbered list below.

1. **Email account**: create the Buttondown account and its four tags. Don't add the key yet (that is step 5).
2. **Domain** (item 10): add it in Vercel and make `www` and the bare domain redirect to one of them.
3. **Fill the facts in `src/config/site.ts`**, one line each: `SITE_URL` (the real domain), `CONTACT_EMAIL`, `EMAIL_PROVIDER_NAME`, `RETENTION_PERIOD`, `DATA_YEAR`. Commit and merge as a normal pull request (CI must pass).
4. **Settings** (items 1–6, 8): branch protection with the required checks, secret scanning, Dependabot alerts, private vulnerability reporting, Actions permissions, and the Firewall rate limit.
5. **Add the key, then redeploy** (item 7): add `EMAIL_PROVIDER` and `EMAIL_API_KEY` in Vercel (never paste the key into chat), then Deployments → latest → ⋯ → Redeploy, so the page drops its "Signups aren't open yet" notice. The build fails while `CONTACT_EMAIL`, `EMAIL_PROVIDER_NAME` or `RETENTION_PERIOD` is missing.
6. **Run `npm run prelaunch`.** It must print "nothing left to settle". Optionally run the gate with `PLACEHOLDERS_STRICT=1 npm run gate`.
7. **Go live:** check the production page and headers, submit a test signup with an address you own, and click the confirmation email.

If you'd rather Claude does steps 3, 6 and 7, say so once the owner steps above are done: it needs the values (contact email, retention period, data year, domain) but never the key.


1. **Branch protection on `main`:** GitHub → repo → Settings → Rules → Rulesets → New ruleset → New branch ruleset.
   - Target: the default branch.
   - Turn on: "Require a pull request before merging", "Require status checks to pass" (add **`checks`**, the CI job, and **Vercel**), and "Block force pushes".
   - Since Stage 6 the **`checks`** job includes the browser gate (axe, links, responsive layout, Lighthouse mobile and desktop at 95 or more), so requiring it protects all of that.
   - Claude merges only after checks pass, so a required review would block Claude's merges unless you add yourself as a bypass actor.
2. **Secret scanning and push protection:** GitHub → repo → Settings → Advanced Security → Secret Protection → Enable, then Push protection → Enable.
3. **Dependabot alerts and security updates:** GitHub → repo → Settings → Advanced Security → Dependabot alerts → Enable, and Dependabot security updates → Enable. Version updates are already configured in `.github/dependabot.yml`.
4. **Private vulnerability reporting** (`SECURITY.md` points to it): GitHub → repo → Settings → Advanced Security → Private vulnerability reporting → Enable.
5. **Actions settings:** GitHub → repo → Settings → Actions → General.
   - "Workflow permissions": **Read repository contents**.
   - Optional: "Require actions to be pinned to a full-length commit SHA"; CI already complies.
6. **Vercel Firewall rate limit:** Vercel → project → Firewall → Configure → New rule.
   - If Request Path equals `/api/waitlist/` and Method equals POST, then Rate Limit: fixed window, 60 s, 5 requests, key IP, action Deny.
   - Save, then Publish.
7. **Vercel environment variables:** Vercel → project → Settings → Environment Variables.
   - Add `EMAIL_PROVIDER` (`buttondown`) and `EMAIL_API_KEY` once the account exists and the facts in `src/config/site.ts` are merged, for Production (and Preview if wanted).
   - Then redeploy: Deployments → latest → ⋯ → Redeploy.
   - Keep Settings → Environment Variables → "Automatically expose System Environment Variables" **on**; the origin check needs it.
8. **Vercel extras stay off:** Analytics, Speed Insights, and Settings → General → Vercel Toolbar, for preview and production.
9. **Optional:** Vercel → Settings → Deployment Protection → "Protection Bypass for Automation". That would let Claude test previews directly; you would set it up, and never paste the secret into chat.
10. **Domain** (when ready): Vercel → Settings → Domains → Add. Then change `SITE_URL` in `src/config/site.ts` (one line) and redeploy.

## 12. Autonomous run (started 2026-12-01)

Resume from the first unchecked item. Part A is PR on `stage/05-launch`; Part B is a new PR on `stage/06-qa`.

**Part A (function and content)**
- [x] A1. The two renamed titles kept; old → new shown in the PR under "Needs owner decision"
- [x] A2. Index math: one data module, one calculation function, tests, `npm run data:check`, $500 minimum on the page
- [x] A3. Waitlist ready for the key: provider interface, Buttondown adapter, `EMAIL_PROVIDER` / `EMAIL_API_KEY`, mocked tests, page states
- [x] A4. Launch switches: one `SITE_URL` in `site.ts`; `npm run prelaunch`
- [x] A5. Claims review: table in the PR; unproven claims reworded as commitments
- [x] A6. Part A PR merged (checks green, preview loads), production checked

**Part B (quality, PR on `stage/06-qa`)**
- [x] B1. Responsive QA (320 / 375 / 768 / 1024 / 1440, light and dark)
- [x] B2. Accessibility (keyboard, focus, zoom, text spacing, contrast, axe zero)
- [x] B3. Performance (Lighthouse desktop and mobile ≥ 95; blocking in CI after two clean runs)
- [x] B4. Share and search basics (Open Graph, Twitter, one Organization JSON-LD, sitemap, robots, 404)
- [x] B5. `.astro` type-check and lint (timeboxed, two tries)
- [x] B6. Finish: PLAN.md refreshed (§11 click paths and launch order), merge, production check

## 13. Decisions made while I was away

(Newest last.)

1. **Index inputs.** The repo has each county's need score, rural flag and its grant before the minimum, but not the raw poverty measures or the weights behind the 90% share. I did not invent them. The calculation function implements the whole published method (weights, 90/10, $500 minimum, news adjustment, whole-dollar rounding), and the site's data module feeds it the recorded pre-minimum amounts. `npm run data:check` proves the output equals `data/index-v0.1.json` and the invariants hold. Supplying the raw measures is open question 8 in §1.
2. **Rounding.** Nearest dollar per county; any leftover dollar goes to the largest county. This reproduces the recorded test run exactly (largest-remainder rounding moved Maricopa and Pima by $1 each against the record).
3. **`SITE_URL`** moved from a Vercel variable into `src/config/site.ts` (one line, as asked). Default stays the fake `https://cistern-arizona.example`, so `npm run prelaunch` flags it.
4. **Env var names:** `EMAIL_PROVIDER` / `EMAIL_API_KEY` replace `WAITLIST_PROVIDER` / `WAITLIST_API_KEY` (nothing was set under the old names). The Privacy placeholder was renamed `EMAIL_PROVIDER_NAME` to avoid the clash.
5. **Hero headline** (and the share image) now read "Every dollar will go where Arizona needs it most." The old present tense claimed money was already being sent.
6. **"Give once" step title** became "Give once, when we open" so it doesn't invite a gift that can't be made yet.

## 14. Blocked

None. Nothing was blocked; two small things were left alone by choice (see decisions 12 and 13).

(Part B, Stage 6)

7. **Browser gate is blocking in CI** after two clean full runs in a row (axe 0 violations in light and dark, links, responsive, keyboard, security headers, Lighthouse mobile and desktop at 100/100/100/100 on `/`). The placeholder check stays warning-only. CI now runs Lighthouse for both presets (`LH_PRESET=both`).
8. **Two TypeScript versions.** `typescript` 6.0.3 for `@astrojs/check`, `typescript-eslint` and `eslint-plugin-astro`; `typescript7` (alias of 7.x) for the project's own `tsc`. First attempt (npm overrides of the tools' peer) failed on a peer conflict; the second (invert it) worked.
9. **`tar` override** (`^8.0.4`): a new advisory (GHSA-25mm-r35j-6hgm) hit the Vercel adapter's dependency tree on 2026-12-01. The build and the function bundle still work. `npm audit`: 0 vulnerabilities.
10. **County table label.** The test-run label is now a visible paragraph above the scrolling box, and the table is named by it (`aria-labelledby`), instead of a `<caption>`: inside the scrolling box it was cut off on phones. The scrolling box is now a labelled, keyboard-focusable region. The gate's check was updated to match.
11. **Anchors and focus.** `scroll-padding-top` on `html` replaced the per-element `scroll-margin-top`, so keyboard focus also lands below the sticky header. Tablet widths show the four steps and four promises as 2×2 instead of 3 + 1. The phone menu's current section also gets an underline (not color alone).
12. **Left alone (nit):** the native select's chevron sits close to the field's right edge. Changing it means a custom chevron, which needs a wrapper element or a hard-coded color; not worth it for a nit.
13. **Left alone:** until `CONTACT_EMAIL` is filled in, `/.well-known/security.txt` has only a commented-out Contact line (RFC 9116 wants one). `npm run prelaunch` lists it, and it's filled by one line in `site.ts`.
14. **Structured data:** one Organization block on `/` with name, URL and description only. Its description avoids "nonprofit" so it can't read as a status claim; the gate checks that. The meta description was cut to 160 characters or fewer.

