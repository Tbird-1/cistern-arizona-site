# Cistern Arizona website

This file briefs Claude Code. Read it fully before writing code, then read `design/desktop-draft.html`, `design/phone-draft.html` and `data/index-v0.1.json`.

## What Cistern Arizona is
A nonprofit **in formation** that pools donations into one fund and grants them to vetted Arizona nonprofits. Need is scored county by county with a published formula (the Arizona Needs Index). AI reads Arizona news daily and flags emerging needs; a person approves every flag, and a human grants committee approves every grant.

**Legal status rule (never break this):** Cistern Arizona is not yet a registered 501(c)(3). The site must not accept donations or say gifts are tax-deductible. Every page footer carries the in-formation notice from the drafts. Donation buttons stay hidden behind a feature flag (`DONATIONS_ENABLED=false`) until the board says otherwise.

## Source of truth
- `design/desktop-draft.html` and `design/phone-draft.html` are the approved first drafts, exported from a design canvas. They use a custom template format (`<x-dc>`, `{{holes}}`, `<sc-if>`): treat them as the spec for **layout, structure and meaning**, not code to copy. Rebuild cleanly. Since Stage 3 (owner decision, 2026-12-01), the colors, radii, shadows and copy wording follow this file instead of the drafts.
- Copy: keep the meaning of the drafts; the wording may be made plainer and calmer (a serious foundation or public agency, not a startup), and every changed sentence is listed old → new in its PR. **One text at every width:** no separate phone and desktop versions of a sentence (owner decision, 2026-12-01; this retires D5). Don't invent statistics, testimonials, partner logos or impact numbers.
- **Missing facts:** every one lives in one config file, `src/config/site.ts`, and renders as a tidy bracketed marker such as `[contact email]`. Each is filled in later by changing one line there. The gate and CI list the unfilled ones as warnings (a hard failure right before launch).
- `data/index-v0.1.json` holds the Needs Index test results (with the $500 minimum grant applied). Label it everywhere as a test run, not live grants.

## Stack
- **Astro** (static output, zero JS by default) with TypeScript.
- Plain CSS with custom-property design tokens in `src/styles/tokens.css`. No Tailwind unless it clearly helps.
- Motion: CSS first (transitions, scroll-driven animations). Add a small JS library only if a specific effect needs it.
- Deploy: GitHub repo → Vercel (free tier), preview deploy on every branch. Vercel Analytics, Speed Insights and the toolbar stay off.
- Waitlist: the form posts to the site's own server function (`/api/waitlist/`), which forwards to the email service (Buttondown or Mailchimp: the owner hasn't chosen yet, so until then the form says signups aren't open) using a key from an environment variable. Keys live in environment variables, never in the repo, and are never asked for in chat. With no key set, the function stores nothing and the form says so.
- Later: Every.org donate button, behind `DONATIONS_ENABLED`.

## The site is one page (owner decision, 2026-11-30)
Cistern Arizona is a **single scrolling page**: simple, modern and easy to use beats more pages. Do not add routes, sub-pages, a county map or page-to-page transitions without the owner's explicit say-so. The only other route is the `404` page.

`/` has these sections, in this order, following `design/desktop-draft.html` and `design/phone-draft.html` closely (they are the approved look and copy):
1. **Header:** logo, anchor links (How it works, The Index, Our promises), a "Join the waitlist" button, theme toggle. On phones: the slide-down menu.
2. **Hero**, with the "Why Cistern?" card.
3. **How it works:** four steps (cards on desktop, numbered timeline on phones).
4. **The Index:** the five-county bar chart from the drafts, labeled "test run, not live grants". Below it, two `<details>` sections, so they work without JavaScript:
   - "See all 15 counties": a simple table from `data/index-v0.1.json`.
   - "How the score works": the method in 4–5 plain sentences: weights 40% poverty, 30% child poverty, 15% persistent poverty, 15% rural; the 10% rural set-aside; the $500 minimum grant; the news adjustment capped at +10%; and that a person approves every AI flag and a grants committee approves every grant.
5. **Our promises:** the four promises from the drafts. The two the organization can't back up yet are worded as commitments: "We'll publish our AI instructions" and "Every grant will be listed in a public ledger."
6. **Waitlist form** (see Stack).
7. **Footer:** the in-formation legal notice, contact `[contact email]` (from `src/config/site.ts`), and an expandable "Privacy" `<details>` saying what the waitlist stores and why.

UI principles: clarity first, with one main action (join the waitlist) visible within the first screen on every device. A calm, professional look that doesn't read as AI-generated: generous spacing, no pill badges or "·"-separated taglines, at most one small eyebrow label per section (none where the heading already says it), cards only where grouping helps, thin borders or whitespace instead of shadows, no gradients, glows, blurs, blobs, emoji or sparkle icons. Sentence-case headings.

## Design system (updated 2026-12-01, owner decision for Stage 3)
- Fonts: Archivo 600/700/800 for headings, Public Sans 400/500/600 for body, and no other faces. Self-hosted with the Fontsource packages. Tabular numerals for every figure in the table, the chart and money amounts.
- Colors: **light** has a soft, low-saturation blue page ground (around `#EEF3F9`) with white or near-white surfaces for cards and the table. **Dark** has a deep navy ground (around `#0F1B2D`) with slightly lighter navy surfaces. The accent is a blue that passes WCAG AA on both. Exact values live only in `src/styles/tokens.css`: every color in the site comes from a token (no hex values in components), and `theme-color` follows the theme. The gate checks contrast for every text, button, link, focus ring, bar and table pair in both themes.
- Dark theme follows the OS setting plus a toggle that remembers the choice. Fade between themes smoothly.
- 8 px spacing scale, **one corner radius (6 px) across the site**, thin borders, no shadows, content max-width 1160 px, body text around 60–70 characters per line.

## Motion (subtle; keep it calm and intentional)
- Hero lines fade up in sequence on load; sections fade and rise as they scroll into view; cards in a row are staggered.
- Index bars fill in as they come into view.
- Hover: no lift or shadow; cards may change border color; nav links get a sliding underline; buttons darken and press to 0.97 scale.
- Smooth scrolling to sections, and an active-section indicator in the nav that follows the section you're in.
- A signature moment, kept restrained: in the hero, a thin water line inside the cistern logo rises slowly on load, a nod to the name. No parallax overload, no autoplay video.
- Durations 150–250 ms for small interactions, 300–500 ms for larger ones; ease-out curves. Everything respects `prefers-reduced-motion` and works with JavaScript off.

## Quality bar
- Mobile first. The phone draft is the spec for small screens: slide-down menu with dimmed backdrop, focus kept inside the open menu, closes with Escape, numbered vertical timeline, full-width buttons, touch targets at least 44 px.
- Accessibility: semantic HTML, visible focus rings, keyboard-only use works everywhere, text contrast at least 4.5:1, information never shown by color alone (every bar has its number beside it).
- Performance: Lighthouse 95+ in all four categories on mobile; no layout shift; images in AVIF/WebP with width and height set.
- Forms: labels, helper text, inline error states, a loading state on submit, and a success state.
- Basic SEO: title, description, canonical URL, Open Graph and Twitter tags, robots.txt, sitemap.
- Security: strict headers including a CSP with no inline scripts, set in `vercel.json` (Stage 4). CI runs on every PR; third-party actions are pinned to commit SHAs.
- Dependencies: ask before adding any. Approved dev tools (2026-12-01): eslint, typescript-eslint, eslint-plugin-astro, prettier, prettier-plugin-astro, @astrojs/check, html-validate, linkinator.

## Working agreement
- Build order: tokens and layout (done, Stage 1) → the single page (done, Stage 2) → design polish (Stage 3) → security and backend cleanup with CI (Stage 4) → launch (Stage 5). See `PLAN.md`.
- Every stage passes the quality gate (`npm run gate`) before its pull request opens.
- Small commits with clear messages. Open a pull request per stage with the Vercel preview link, screenshots at 390 px and 1440 px, and the gate results. Claude may merge its own pull request (owner decision, 2026-11-30), but only with squash and merge, one PR per stage, and only after the build and the quality gate pass and the Vercel preview deployment is ready. After merging, check that production loads.
- Ask before adding any paid service, analytics or tracking. No third-party tracking scripts by default.
