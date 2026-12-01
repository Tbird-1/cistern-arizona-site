// @ts-check
import { defineConfig } from 'astro/config';
import vercel from '@astrojs/vercel';
import sitemap from '@astrojs/sitemap';

// SITE_URL is set in Vercel once a domain exists; until then canonical URLs
// point at a clearly fake host so nothing looks production-ready by accident.
const site = process.env.SITE_URL || 'https://cistern-arizona.example';

export default defineConfig({
  site,
  output: 'static',
  // One canonical URL per path. The waitlist form posts to /api/waitlist/ (with
  // the slash); Vercel 308-redirects slashless paths before any lookup.
  trailingSlash: 'always',
  build: { format: 'directory', inlineStylesheets: 'always' },
  adapter: vercel({ webAnalytics: { enabled: false } }),
  integrations: [sitemap({ filter: (page) => !page.includes('404') })],
});
