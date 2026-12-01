# Cistern Arizona website: build plan

**v3 (2026-11-30): the site is now a single page. Approved by the owner, with Q1–Q3 accepted as recommended** (sticky header, a compact "Join" button in the phone header, and the Q3 commitment wording).
**Source of truth:** `CLAUDE.md`. If CLAUDE.md and this plan ever disagree, CLAUDE.md wins.
**Review:** an independent critic checked this version against the owner's brief. It found 1 blocker and 10 other issues, and all are addressed below.

**Superseded:** the earlier 8-stage, multi-page plan. Future stages must not bring back routes, sub-pages, a map or page transitions.

## 1. Where things stand

- **Stage 1 (foundation) is merged** as PR #1, squash-merged to `082bfa3`. It contains:
  - the design tokens and dark theme
  - fonts that don't shift the layout as they load
  - the header, footer and theme toggle
  - `DONATIONS_ENABLED = false`
  - the quality gate (`npm run gate`)
- **Vercel is connected.**
  - Production (`cistern-arizona-site.vercel.app`) is public. I checked it with real Vercel routing: the trailing-slash 308, the 404, HSTS, no toolbar and no third-party origins.
  - **Branch previews sit behind Vercel's login** (Deployment Protection). The owner can open them; I can't test them. So the gate runs on a local copy of Vercel's routing, and I re-check production after each merge.
  - If you'd like me to test previews directly, Vercel offers a "Protection Bypass for Automation" secret. It's optional, and you would set it up yourself. I'd never ask for it in chat.

## 2. Owner decisions in force

| | Decision |
|---|---|
| D1 | The waitlist posts to one Vercel server function. It must work with no email service connected; you add the key in Vercel before launch. |
| D2 | Vercel only. Analytics, Speed Insights and the toolbar stay off. |
| D3 | Node 22 and the approved dependencies. Ask before adding any other. |
| D4 | Buttondown is the likely provider. I won't create an account or a key; placeholders are fine. |
| D5 | Phone-draft copy on small screens, **except for the nav label** (see D9). |
| D6 | The two promises that can't be backed up yet are worded as commitments: "We'll publish our AI instructions" and "Every grant will be listed in a public ledger." |
| D7 | Squash and merge, one PR per stage. **Changed 2026-11-30:** I may merge my own PR once the build and gate pass and the Vercel preview deployment is ready, then I check production. |
| D8 | One scrolling page plus a 404. No `/index`, `/method` or `/about` pages, no privacy page, no county map, no page transitions. |
| D9 | The nav label is "Our promises" at every width, including the phone menu. Your brief overrides the drafts' "Principles" and "What we promise" here. The section heading keeps the drafts' wording, "What we promise". |

I'll never ask you to paste a key into chat.

## 3. Questions for you (each has a recommendation; reply "OK" to accept all three)

**Q1. Sticky header?**
- **Why it matters:**
  - In the drafts, the header scrolls away with the page. So the nav indicator that "follows the section you're in" would never be on screen while you're in a section.
  - A slim header that stays at the top, also called a sticky header, fixes that.
  - It also keeps "Join the waitlist" visible at all times, which serves the "one main action" principle.
- **Recommendation: yes.**
  - Same height as now, with the same border.
  - On scroll it gets the page background so content doesn't show through.
  - Sections leave room for it when you jump to them.
  - This changes the drafts' layout.

**Q2. A compact "Join" button in the phone header?**
- **Why it matters:**
  - The phone draft's header has only the logo and the menu button.
  - At 360×640, the hero's "Join the waitlist" button lands at roughly 560–620 px down the screen, so it may sit at the fold or just below it.
  - Your rule is that the main action is visible within the first screen on every device.
- **Recommendation:** add a compact "Join" button to the phone header, between the logo and the menu button, at least 44 px tall. Combined with Q1, it stays visible the whole time.

**Q3. Reword two more sentences as commitments?**
- **Why it matters:** two sentences in the approved copy, outside the promise cards, also claim things that aren't true yet.
  - *How it works*, step 4, says "We publish where every dollar went." on desktop and "We publish every dollar." on phone.
  - The *Open method* body says "Our formulas, data and AI instructions are published…".
- **Recommendation:**
  - Step 4: "A grants committee will approve each grant to a vetted local nonprofit, and we'll publish where every dollar went." On phone, the second half reads "We'll publish every dollar."
  - The exact final text of both promise cards:

    | Card | Desktop | Phone |
    |---|---|---|
    | **Open method** | "Our formula and data are published on this page, so anyone can check our math. We'll publish our AI instructions too." | "Formula and data are on this page. We'll publish our AI instructions too." |
    | **Every dollar shown** | "Every grant will be listed in a public ledger, with who received it and why." | "Every grant will be listed in a public ledger." |

  - Step 4's other sentence ("A grants committee approves each grant…") describes how the process works, not something that has already happened, so it could stay as written. I've reworded it anyway for consistency. Tell me if you'd rather keep the original.

## 4. Data facts (checked against `data/index-v0.1.json`)

- **Counties:** 15, sorted by severity.
- **Test pool:** the test allocations add up to exactly $100,000. Before the minimum is applied they add up to $100,001, a rounding difference in the source.
- **The $500 minimum:**
  - Greenlee rises from $171 to $500.
  - Every other county ends up 0.31% (Santa Cruz) to 0.39% (La Paz) below its pre-minimum amount.
  - That second point is my inference from the numbers. The site won't state it.
- **Draft bars:** they match the JSON rounded to whole numbers: Apache 100, Navajo 77, Santa Cruz 64, La Paz 48, Gila 45.

## 5. Stage 2: the single page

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
   - `Contact: [PLACEHOLDER: contact email] · © 2026 Cistern Arizona`.
   - **`<details>` "Privacy"** (new copy). It states:
     - what the waitlist stores (name, email, ZIP, role) and why
     - the provider (`[PLACEHOLDER: email provider]`)
     - how long it's kept (`[PLACEHOLDER: retention]`)
     - that every email has an unsubscribe link
     - that the site has no analytics or tracking
8. **404 page:** short new copy with a link home, using the same layout.

### 5.2 Phone and desktop copy (D5): one rule for the whole page

- **One copy of the markup:** each section is built once, with a single `h1` and a single form, and no ID appears twice.
- **Text that differs** is written as a pair of short spans, `.copy-wide` and `.copy-narrow`.
  - **The switch is at 600 px**, the same breakpoint as the phone layout.
  - **The unused span gets `display: none`,** which hides it from screen readers as well.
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

## 7. Stage 3: launch (after you merge Stage 2)

- **You:** add the Buttondown key and `SITE_URL` in Vercel.
- **Me:** re-run Lighthouse and the browser checks against production.
- **You:** decide on a domain.
- **Final report:**
  - the live link
  - the complete list of placeholders
  - the final scores
  - the three improvements I'd make next

## 8. Dependencies

Nothing new. `mapshaper` is removed. What remains:
- **For the site:** Astro, the Vercel adapter, the sitemap integration, Fontsource and TypeScript.
- **For the gate:** Playwright, axe-core and Lighthouse.

## 9. Risks

| Risk | Plan |
|---|---|
| A sticky header (Q1) could cover the targets of anchor links. | `scroll-margin-top` is set to the header's height, and the gate checks that headings stay visible. |
| Short phone and desktop text pairs. | Rule 5.2, plus a gate check on rendered text. |
| Branch previews are behind a login, so I can't test them. | The gate runs locally on the same handler code, and production is re-checked after each merge. A bypass secret is available if you want it. |
| An old `/index` link survives from the brief Stage 1 deploy. | It 404s with a link home. It was never shared. |

## 10. Placeholders so far

- contact email
- email provider
- how long waitlist data is kept
- the site's domain (`SITE_URL`)
