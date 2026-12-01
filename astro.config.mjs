// @ts-check
import { defineConfig } from 'astro/config';
import vercel from '@astrojs/vercel';
import sitemap from '@astrojs/sitemap';
import { securityHeadersIntegration } from './scripts/security-headers.mjs';

// SITE_URL is set in Vercel once a domain exists; until then canonical URLs
// point at a clearly fake host so nothing looks production-ready by accident.
const site = process.env.SITE_URL || 'https://cistern-arizona.example';

export default defineConfig({
  site,
  output: 'static',
  // One canonical URL per path. The waitlist form posts to /api/waitlist/ (with
  // the slash); Vercel 308-redirects slashless paths before any lookup.
  trailingSlash: 'always',
  // No inline <style> or <script> in the built pages, so the Content-Security-Policy
  // (vercel.json) can be style-src 'self' and script-src 'self' with no 'unsafe-inline'.
  // inlineStylesheets 'never' emits the CSS as files; assetsInlineLimit 0 stops Vite
  // and Astro inlining small scripts (Astro inlines processed <script>s under it).
  build: { format: 'directory', inlineStylesheets: 'never' },
  vite: { build: { assetsInlineLimit: 0 } },
  adapter: vercel({ webAnalytics: { enabled: false } }),
  // securityHeadersIntegration must run after the adapter (it edits the adapter's
  // .vercel/output/config.json); Astro always runs the adapter's hooks first.
  integrations: [sitemap({ filter: (page) => !page.includes('404') }), securityHeadersIntegration()],
});
