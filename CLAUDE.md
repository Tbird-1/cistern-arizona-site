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
- Motion: CSS first (transitions, scroll-driven animations, View Transitions API). Add a small JS library only if a specific effect needs it.
- Deploy: GitHub repo → Vercel or Netlify (free tier), preview deploy on every branch.
- Waitlist: an email service form endpoint (Buttondown or Mailchimp; owner to pick). Keys live in environment variables, never in the repo.
- Later: Every.org donate button, behind `DONATIONS_ENABLED`.

## Pages
1. `/`: the home page from the drafts (hero, Why "Cistern", How it works, Index preview, promises, waitlist, footer).
2. `/index`: the Arizona Needs Index. An SVG map of Arizona's 15 counties colored by severity, a sortable table from `data/index-v0.1.json`, and the method in plain language: weights 40% poverty, 30% child poverty, 15% persistent poverty, 15% rural; 90% base pool by need weight, 10% rural set-aside, $500 minimum grant, news adjustment capped at +10%. County shapes must come from public-domain Census TIGER/Line cartographic boundaries; simplify them and credit the source.
3. `/method`: the full method, AI's limited role, and how a news flag gets approved.
4. `/about`: mission, name story, board (`[PLACEHOLDER]` until named), contact.
5. `404` page and a privacy page (what the waitlist stores and why).

## Design system (from the drafts)
- Fonts: Archivo 600/700/800 for headings, Public Sans 400/500/600 for body. Self-host them with the Fontsource packages.
- Colors (light): ground `#F7F4EF`, surface `#FFFFFF`, ink `#17262B`, muted text `#3E4F54`, caption `#4A5A5F`, border `#E4DCCF`, primary teal `#0E5A5F`, primary hover `#0A474B`, tint `#E3EEEC`, bar track `#EEE8DE`.
- Add a dark theme with the same semantic tokens (near-black teal ground, off-white ink, a brighter teal accent that passes WCAG AA), following the OS setting plus a toggle that remembers the choice. Fade between themes smoothly.
- 8 px spacing scale, radii 8 / 14 / 16 px, content max-width 1160 px, body text 55–75 characters per line.

## Motion (keep it calm and intentional)
- Hero lines fade up in sequence on load; sections fade and rise as they scroll into view; cards in a row are staggered.
- Index bars and map colors fill in as they come into view; on the `/index` page, hovering or tapping a county highlights its table row and the reverse.
- Hover: cards lift 4 px with a soft shadow; nav links get a sliding underline; buttons darken and press to 0.97 scale.
- An active-section indicator in the nav that slides to the current section.
- Page-to-page transitions with the View Transitions API (the logo and page title carry over).
- A signature moment, kept restrained: in the hero, a thin water line inside the cistern logo rises slowly on load, a nod to the name. No parallax overload, no autoplay video.
- Durations 150–250 ms for small interactions, 300–500 ms for larger ones; ease-out curves. Everything respects `prefers-reduced-motion` and works with JavaScript off.

## Quality bar
- Mobile first. The phone draft is the spec for small screens: slide-down menu with dimmed backdrop, focus kept inside the open menu, closes with Escape, numbered vertical timeline, full-width buttons, touch targets at least 44 px.
- Accessibility: semantic HTML, visible focus rings, keyboard-only use works everywhere, text contrast at least 4.5:1, information never shown by color alone (the map always has the table beside it).
- Performance: Lighthouse 95+ in all four categories on mobile; no layout shift; images in AVIF/WebP with width and height set.
- Forms: labels, helper text, inline error states, a loading state on submit, and a success state.
- Basic SEO: titles, descriptions, Open Graph image, sitemap.

## Working agreement
- Build in this order: tokens and layout → home page → phone polish → `/index` page with the map → other pages → motion pass → accessibility and performance pass → deploy.
- Small commits with clear messages. Open a pull request per stage so the owner can review a preview link.
- Ask before adding any paid service, analytics or tracking. No third-party tracking scripts by default.
