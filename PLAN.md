# Cistern Arizona website: build plan

Status: **approved 2026-11-30.** The owner's answers to the questions in section 1:

- **D1:** Option A, a single Vercel function. It must work with no email service connected; the owner adds the key in Vercel before launch.
- **D2:** Vercel, with analytics turned off.
- **D3:** Node 22 and the listed dependencies are approved.
- **D4:** Buttondown is the likely choice, but no account or key gets created, and a placeholder is fine.
- **D5:** Phone copy on small screens.
- **D6:** The two promises are reworded as future commitments: "We'll publish our AI instructions" and "Every grant will be listed in a public ledger."
- **D7:** Squash and merge.

Rule from the owner: never ask for a key in chat.
Source of truth: `CLAUDE.md`. Where this plan and CLAUDE.md disagree, CLAUDE.md wins.
v2 includes the fixes from an independent review of v1, which found 21 issues, including 1 blocker about the waitlist form (see D1).

## 0. What I read and what I checked

- I read `CLAUDE.md`, `design/desktop-draft.html`, `design/phone-draft.html` and `data/index-v0.1.json`. These files are in `~/Downloads/cistern-arizona-site/`, **not in this repo yet.** Stage 1 copies them in unchanged.
- I ran these data checks:
  - There are 15 counties, sorted by severity, highest first.
  - The final grants add up to exactly **$100,000**, the test pool.
  - The before-minimum amounts add up to $100,001, a $1 rounding difference in the source.
  - Greenlee goes from $171 to the $500 minimum. Every other county's amount is between 0.31% (Santa Cruz) and 0.39% (La Paz) lower than its before-minimum figure. That's my inference from the JSON; nothing in the sources states it.
  - The 7 rural counties total $24,583.
  - The draft's bars match the JSON, rounded to whole numbers.
- Environment:
  - **Node.js is not installed.** Homebrew is.
  - The GitHub CLI is logged in.
  - The repo is `Tbird-1/cistern-arizona-site`, and it's public.
  - No Vercel or Netlify CLI is installed.

## 1. Decisions I need from you before Stage 1

**D1. How the waitlist form submits.** This is the blocker the review found. The drafts call for inline errors and a "You're on the list." success state, and the site also has to work with JavaScript off. A static page can't do both by posting straight to Buttondown or Mailchimp:
- Their embed endpoints send JavaScript-off users to the provider's own page.
- Those endpoints block the browser from reading the reply, so the page can't show errors such as "already subscribed".
- Buttondown's embed only takes email, tags and `metadata__*` fields.
- Mailchimp's hosted pages set cookies and may show reCAPTCHA.

- **Option A (recommended).** One small server function on the host (`/api/waitlist`). It holds the provider API key in an environment variable and posts to the provider.
  - With JavaScript off, the browser is redirected to an on-site "You're on the list." page.
  - With JavaScript on, the page shows the inline states.
  - The visitor never leaves the site, and no provider cookies are set.
  - It costs one dependency (`@astrojs/vercel` or `@astrojs/netlify`). The function runs on the host's free tier.
- **Option B.** No function. Post straight to the provider's embed endpoint and set the provider's "after subscribe" redirect to our thanks page.
  - The JavaScript-on experience is weaker: no "already subscribed" or server errors, only checks done in the browser.
  - The provider may show its own page and cookies along the way.

**D2. Hosting: Vercel or Netlify.** I recommend Vercel. Previews for every branch are simple, and D1's Option A is easy there. Analytics, Speed Insights and the preview toolbar stay **off**.

**D3. Approval of the dependencies** in section 4, plus installing Node.js 22 LTS with Homebrew.

These can wait until the PR that needs them:
- **D4. Waitlist provider**, Buttondown or Mailchimp, needed for Stage 2. Buttondown is simpler and has no tracking by default.
- **D5. Phone vs desktop copy.** The drafts have different approved text:
  - The phone hero is shorter.
  - The phone "Why Cistern" text is shorter.
  - The phone eyebrow reads "In formation · All 15 counties".
  - The phone link reads "Read the full method".
  - The nav labels differ: "Principles" on desktop, "What we promise" on phone.

  Do you want the phone copy shown on small screens, as specced, or the desktop copy everywhere? Needed for Stage 3.
- **D6. Promises the site can't back up yet.**
  - "AI instructions are published."
  - "A public ledger lists each grant."

  Should these stay as written, have "at launch" added, or link to a `[PLACEHOLDER]`? A skeptical journalist will click looking for them. Needed for Stage 2.
- **D7. Merge method** for PRs: squash, merge commit or rebase. Stacked branches need to know which. I suggest a merge commit or rebase.

## 2. Stages

The stages follow the CLAUDE.md order:
- Each stage has its own branch (`stage/NN-name`) and its own PR, with the previous stage's branch as its base so you only see that stage's changes.
- After you merge, I rebase the next branch onto `main` (`git rebase --onto`, `--force-with-lease`), re-run the gate and update the PR's scores.
- I never merge.

Sizes are rough estimates of my working time. **If a stage goes past 2× its estimate, I stop and report to you before continuing.**

### Stage 1: Foundation (about 2 h)
- **Setup**
  - Node 22 is pinned with `.nvmrc` and `engines`.
  - Astro outputs a static site, except for the `/api/waitlist` function if you pick D1 Option A.
  - TypeScript runs in strict mode.
  - Astro uses `trailingSlash: 'always'`.
  - `.gitignore` includes `.env`, and a committed `.env.example` lists the variable names with no values.
- **Tokens**
  - `src/styles/tokens.css` holds every token from CLAUDE.md.
  - The dark theme is defined once under `@media (prefers-color-scheme: dark) :root:not([data-theme=light])` and once under `[data-theme=dark]`, plus `<meta name="color-scheme">`.
  - The draft's input border `#B9C4C2` on white is 1.79:1, which fails the 3:1 minimum for form controls (WCAG 1.4.11). I'll darken that token and note the change in the PR.
- **Fonts**
  - `@fontsource-variable/archivo` and `@fontsource-variable/public-sans`: two files, Latin only.
  - Only the body font is preloaded.
  - Fallback fonts are size-matched so swapping fonts causes no layout shift.
- **Layout**
  - Skip link, header, footer with the exact in-formation notice from the drafts, and a no-JS fallback that follows the OS theme.
  - The theme toggle stays hidden until JS loads.
  - A tiny inline script sets the theme before the page draws, so there's no flash of the wrong theme.
- **Config:** `src/config.ts` sets `DONATIONS_ENABLED = false`.
- **Source files:** CLAUDE.md, the drafts and the data are copied into the repo.
- **Gate scripts**, run at every stage from here on (section 3).
- **Preview deploys:** connected once you've done D2.
- **Done when:**
  - The layout renders at 360, 390, 430 and 1440 px in both themes.
  - The theme choice persists across reloads and pages with no flash.
  - The contrast script passes for text (4.5:1) and for UI boundaries, focus rings and map bands (3:1) in both themes.
  - `/index/` resolves correctly on the deployed preview (see R1).

### Stage 2: Home page (about 3 h)
- **Sections:** hero, Why "Cistern", How it works, Index preview, What we promise, waitlist, footer.
- **Index preview**
  - The bars are generated from the JSON and labeled "test run, not live grants".
  - "Read the full method…" links to `/index/`.
- **Waitlist**
  - Built as decided in D1.
  - Visible labels, helper text, inline errors, a loading state and a success state.
  - Works with JS off.
  - If the endpoint isn't configured, the form says "not connected yet" and stores nothing.
- **Done when:**
  - The page matches the desktop draft at 1440 px.
  - Every sentence traces to a draft.
  - Lines are 55–75 characters.
  - The form is tested with JS on and off, including the error paths.

### Stage 3: Phone polish (about 2 h)
- **Nav:** separate elements for the desktop nav and the phone menu, with labels that don't collide for screen readers.
- **Phone menu**
  - Uses `<dialog>` with `showModal()`: a dimmed backdrop, the rest of the page inert, Escape to close and focus returned to the menu button.
  - A small script closes it on a backdrop tap or a link tap.
  - With JS off, the menu button is a link to the footer nav.
- **Phone layout:** numbered vertical timeline, full-width buttons, checkmark list for the promises, and copy as decided in D5.
- **Done when:**
  - The layout works at 360, 390 and 430 px with no horizontal scroll.
  - A script finds zero touch targets under 44 px.
  - The keyboard test of the menu passes.

### Stage 4: `/index/`, the signature piece (about 5 h)
- **Boundaries**
  - The Census Bureau **Cartographic Boundary File**, `cb_2023_us_county_5m` (public domain). The URL and SHA-256 are pinned in a committed script.
  - The script filters to Arizona (STATEFP 04), projects to an Albers projection and simplifies with mapshaper to about 25 KB or less.
  - It joins by county name and fails the build if any of the 15 don't match.
  - The page credits "U.S. Census Bureau, Cartographic Boundary Files, 2023".
- **Map**
  - Each county is an SVG link (`<a href="#row-apache">`) with a label like "Apache, need score 100, rural, band 5". It works and is focusable with JS off.
  - Each table row links back to its county.
  - With JS, the map becomes a single Tab stop with arrow-key movement.
  - Hovering, focusing or tapping a county highlights its row, and the reverse.
- **Not by color alone**
  - Five shaded bands, each with a visible band number or pattern.
  - Rural counties get a symbol.
  - The table is always shown beside the map.
- **Table**
  - Column headers are real buttons with `aria-sort`.
  - With JS off, the table is sorted by severity.
  - Severity and the test allocation are shown in separate columns, so Navajo getting more dollars than Apache reads correctly.
- **Method and labeling**
  - The method is in plain language, quoting the CLAUDE.md figures.
  - "Test run, not live grants" appears in:
    - the heading area
    - the map caption
    - the table caption
    - the meta description
  - Money columns are labeled "test allocation".
- **New copy:** any sentence that isn't in the drafts or CLAUDE.md is listed in the PR for your approval. That includes the Greenlee and minimum-grant explanation and the $1 rounding note.
- **Done when:**
  - A script confirms every number matches the JSON.
  - The map and table work with the keyboard alone.
  - Both work with JS off.
  - VoiceOver in Safari is checked in this stage.

### Stage 5: Other pages (about 3 h)
- **Pages:** `/method/`, `/about/`, `/privacy/`, `404`, the sitemap, and titles, descriptions and canonical tags for every page.
- **Open Graph image:** a 1200×630 PNG. It shows no index numbers, so it can't be shared without the "test run" label.
- **Copy:** the drafts contain no copy for these pages (R2).
- **Privacy page.** It lists:
  - every waitlist field (name, email, ZIP, role) and why each is collected
  - the provider (`[PLACEHOLDER]` until D4)
  - retention and how to unsubscribe (`[PLACEHOLDER]`)
  - that the site uses no analytics or tracking

  The fact checker confirms the field list matches the built form.
- **Done when:** every page exists, every sentence is either approved copy or a facts-only draft listed for your review, and missing facts are `[PLACEHOLDER]`.

### Stage 6: Motion pass (about 3 h)
- **Load and scroll**
  - Hero stagger. The headline is **not** faded in from invisible, because the main load-speed score is measured on it; it only moves, and the lines below it fade in.
  - Sections reveal as they scroll into view, using CSS scroll-driven animations. Browsers without them show the content normally.
  - Bars and map colors fill in when they come into view.
- **Hover and interaction:** cards lift, nav links get a sliding underline and buttons press down.
- **Navigation**
  - An active-section indicator in the nav.
  - **CSS-only page transitions** (`@view-transition { navigation: auto }`): the logo and title carry over, with no client-side router. Safari 18.2+ and Chromium animate them; Firefox just loads the page normally.
- **Theme fade and logo**
  - The theme fade runs through `document.startViewTransition()` only when you toggle, never on load.
  - The water line in the logo rises.
- **Reduced motion:** every effect is inside `prefers-reduced-motion: no-preference`.
- **Done when:**
  - Recordings show each effect.
  - Reduced motion turns them all off.
  - Layout shift stays at 0.
  - The load-speed score is the same with motion on and off.
  - axe passes both with reduced motion and after each section has scrolled fully into view.

### Stage 7: Accessibility and performance pass (about 2 h)
- A full sweep of every page in both themes.
- A written keyboard-only walkthrough.
- A VoiceOver check of every page.
- Fixes for anything found.
- **Done when:** every page passes the gate thresholds with no exceptions.

### Stage 8: Launch (about 1 h)
- A production deploy and a custom domain if you have one, only after your OK.
- **Done when:** you have the final report:
  - the live or preview link
  - the complete placeholder list
  - the final Lighthouse, axe and keyboard results per page
  - the three improvements I'd make next

## 3. Standard gate (every stage, before its PR opens)

**Workflow lanes**
1. **Build:** writes the stage.
2. **Hostile reviewer:** tries to break accessibility, the layout at 360, 390, 430 and 1440 px, and performance. Each finding is checked again before I act on it.
3. **Fact checker:** compares every sentence and number on the built pages with CLAUDE.md, the drafts and the JSON, and lists anything without a source.

**Pass bars.** A stage that misses one doesn't open its PR, or opens it with the miss marked as a blocker.
- Lighthouse mobile scores of **95+ in all four categories** on every changed page.
  - Measured on a local production build, so preview toolbars don't skew the scores.
  - Each page is run 3 times and the middle score is reported.
  - The production URL is measured again in Stage 8.
- axe-core finds **zero serious or critical** issues in both themes.
- A **keyboard-only pass** of every changed page, written up.
- The contrast script passes: text 4.5:1, UI boundaries, focus rings and map bands 3:1, in both themes.
- **No-JS run:** the content, nav, table and form all work.
- **Legal check:** every built page has the exact footer notice. No page has a "donate" call to action or "tax-deductible" wording outside that notice. `DONATIONS_ENABLED` is false.
- **No tracking:** a headless browser loads every page and fails if any request goes to a third party, other than the waitlist endpoint if D1 picks Option B.
- **Secrets:** a scan of the diff finds no keys or tokens, and `.env` is not tracked.

**Each PR contains**
- a summary
- the measured scores
- screenshots at 390 and 1440 px, committed to an orphan `pr-assets` branch at `pr-<n>/<sha>/` and embedded by URL
- the new sentences awaiting your approval
- the placeholder list so far
- what I need from you

## 4. Dependencies (asking now; all free and open source)

**Shipped to the site**
- `astro`
- `typescript`
- `@fontsource-variable/archivo`
- `@fontsource-variable/public-sans`
- `@astrojs/sitemap`
- With D1 Option A, also `@astrojs/vercel` or `@astrojs/netlify`.

There's no UI framework and no animation library. The menu, map, sort, theme and form scripts are written by hand.

**Development only**
- `mapshaper`
- `playwright`, which also downloads its own test browser, about 150 MB, outside the repo
- `@axe-core/playwright`
- `lighthouse`

**System:** Node.js 22 LTS installed with Homebrew.

I'll stop and ask before adding anything not on this list.

## 5. Risks

| # | Risk | Plan |
|---|------|------|
| R1 | Hosts treat `/index` as the home page's `index.html` before any rewrite applies. | Make `/index/` the canonical URL everywhere and add a **forced redirect** from `/index` to `/index/` (a rewrite won't work). A test checks both paths on the deployed preview. |
| R2 | The drafts contain no copy for `/method`, `/about`, `/privacy` or `404`, or for parts of the `/index` method. | Use facts from CLAUDE.md, word for word where possible. Every new sentence is listed for your approval, and missing facts become `[PLACEHOLDER]`. |
| R3 | The data year isn't stated: which SAIPE year and which RUCC vintage. | Show `[PLACEHOLDER: data year]` next to the source credit. |
| R4 | Navajo's test allocation is higher than Apache's even though Apache's severity is higher. It's correct, because more people live in Navajo County, but it looks like a bug. | Show severity and allocation in separate columns, explained with the approved home copy: "the biggest counties still receive the most dollars…". |
| R5 | Reaching Lighthouse 95+ on mobile. | Variable fonts with size-matched fallbacks, the headline not faded in from invisible, a small map file, no client-side framework. Measured at every stage. |
| R6 | Preview deploys need your hosting account. | You connect the repo once, about 5 minutes, with steps in the Stage 1 PR. Until then, PRs include screenshots and a local preview command. |
| R7 | Squash merges break stacked branches. | Use the merge method from D7, `rebase --onto`, and re-run the gate after every rebase. |

**Placeholders known so far**
- contact email (`[YOUR EMAIL]` in the drafts)
- board members
- data year
- waitlist provider and endpoint
- retention period
- domain
