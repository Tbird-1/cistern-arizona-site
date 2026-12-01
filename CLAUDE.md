# Cistern Arizona website

This file briefs Claude Code. Read it fully before writing code, then read `design/desktop-draft.html`, `design/phone-draft.html` and `data/index-v0.1.json`.

## What Cistern Arizona is
A nonprofit **in formation** that pools donations into one fund and grants them to vetted Arizona nonprofits. Need is scored county by county with a published formula (the Arizona Needs Index). AI reads Arizona news daily and flags emerging needs; a person approves every flag, and a human grants committee approves every grant.

**Legal status rule (never break this):** Cistern Arizona is not yet a registered 501(c)(3). The site must not accept donations or say gifts are tax-deductible. Every page footer carries the in-formation notice from the drafts. Donation buttons stay hidden behind a feature flag (`DONATIONS_ENABLED=false`) until the board says otherwise.

## Source of truth
- `design/desktop-draft.html` and `design/phone-draft.html` are the approved first drafts, exported from a design canvas. They use a custom template format (`<x-dc>`, `{{holes}}`, `<sc-if>`): treat them as a visual and content spec, not code to copy. Rebuild cleanly.
- All copy in the drafts is approved. Don't invent statistics, testimonials, partner logos or impact numbers. Missing facts stay as `[PLACEHOLDER]`.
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
7. **Footer:** the in-formation legal notice, contact `[PLACEHOLDER]`, and an expandable "Privacy" `<details>` saying what the waitlist stores and why.

UI principles: clarity first, with one main action (join the waitlist) visible within the first screen on every device. A calm, modern look: generous spacing, the existing colors and fonts, no new decorative elements.

## Design system (from the drafts)
- Fonts: Archivo 600/700/800 for headings, Public Sans 400/500/600 for body. Self-host them with the Fontsource packages.
- Colors (light): ground `#F7F4EF`, surface `#FFFFFF`, ink `#17262B`, muted text `#3E4F54`, caption `#4A5A5F`, border `#E4DCCF`, primary teal `#0E5A5F`, primary hover `#0A474B`, tint `#E3EEEC`, bar track `#EEE8DE`.
- Add a dark theme with the same semantic tokens (near-black teal ground, off-white ink, a brighter teal accent that passes WCAG AA), following the OS setting plus a toggle that remembers the choice. Fade between themes smoothly.
- 8 px spacing scale, radii 8 / 14 / 16 px, content max-width 1160 px, body text 55–75 characters per line.

## Motion (keep it calm and intentional)
- Hero lines fade up in sequence on load; sections fade and rise as they scroll into view; cards in a row are staggered.
- Index bars fill in as they come into view.
- Hover: cards lift 4 px with a soft shadow; nav links get a sliding underline; buttons darken and press to 0.97 scale.
- Smooth scrolling to sections, and an active-section indicator in the nav that follows the section you're in.
- A signature moment, kept restrained: in the hero, a thin water line inside the cistern logo rises slowly on load, a nod to the name. No parallax overload, no autoplay video.
- Durations 150–250 ms for small interactions, 300–500 ms for larger ones; ease-out curves. Everything respects `prefers-reduced-motion` and works with JavaScript off.

## Quality bar
- Mobile first. The phone draft is the spec for small screens: slide-down menu with dimmed backdrop, focus kept inside the open menu, closes with Escape, numbered vertical timeline, full-width buttons, touch targets at least 44 px.
- Accessibility: semantic HTML, visible focus rings, keyboard-only use works everywhere, text contrast at least 4.5:1, information never shown by color alone (every bar has its number beside it).
- Performance: Lighthouse 95+ in all four categories on mobile; no layout shift; images in AVIF/WebP with width and height set.
- Forms: labels, helper text, inline error states, a loading state on submit, and a success state.
- Basic SEO: title, description, Open Graph image, sitemap.

## Working agreement
- Build order: tokens and layout (done, Stage 1) → the single page, complete with phone layout, motion, waitlist and 404 (Stage 2) → launch (Stage 3). See `PLAN.md`.
- Every stage passes the quality gate (`npm run gate`) before its pull request opens.
- Small commits with clear messages. Open a pull request per stage with the Vercel preview link, screenshots at 390 px and 1440 px, and the gate results. Claude may merge its own pull request (owner decision, 2026-11-30), but only with squash and merge, one PR per stage, and only after the build and the quality gate pass and the Vercel preview deployment is ready. After merging, check that production loads.
- Ask before adding any paid service, analytics or tracking. No third-party tracking scripts by default.
