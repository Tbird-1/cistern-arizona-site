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
  // 'always' makes the Vercel adapter emit a 308 from /index to /index/ that runs
  // before the filesystem lookup, so /index never resolves to the home page.
  trailingSlash: 'always',
  build: { format: 'directory', inlineStylesheets: 'always' },
  adapter: vercel({ webAnalytics: { enabled: false } }),
  integrations: [sitemap()],
});
