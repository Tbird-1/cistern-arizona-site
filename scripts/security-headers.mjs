// Security headers: one source of truth, vercel.json.
//
// Three readers use this module:
//  - astro.config.mjs (the integration below): after @astrojs/vercel writes
//    .vercel/output/config.json, it adds a first route that sets the same headers on
//    every response. Vercel documents vercel.json `headers` for projects it builds,
//    but the Build Output API docs do not say whether vercel.json routes are merged
//    into a framework's own config.json, so the headers are written into the build
//    output as well. Both carry identical values, and a route header replaces a
//    header of the same name rather than adding a second one.
//  - scripts/serve.mjs, the local Vercel stand-in the gate tests against.
//  - the gate (scripts/gate/security.mjs), which checks the served headers.
//
// Only the catch-all source "/(.*)" is supported, so the conversion to a Build Output
// API route regex is exact; anything else fails the build instead of being guessed.
import { readFileSync, writeFileSync } from 'node:fs';

const VERCEL_JSON = new URL('../vercel.json', import.meta.url);
export const ROUTE_SRC = '^/(.*)$';

/** The headers every response carries, as { Name: value }, read from vercel.json. */
export function securityHeaders() {
  const { headers = [] } = JSON.parse(readFileSync(VERCEL_JSON, 'utf8'));
  if (headers.length !== 1 || headers[0].source !== '/(.*)') {
    throw new Error('vercel.json: expected exactly one headers entry with source "/(.*)" (see scripts/security-headers.mjs)');
  }
  const out = {};
  for (const { key, value } of headers[0].headers) out[key] = value;
  if (!out['Content-Security-Policy']) throw new Error('vercel.json: no Content-Security-Policy header');
  return out;
}

/** Astro integration: copies the vercel.json headers into .vercel/output/config.json. */
export function securityHeadersIntegration() {
  return {
    name: 'cistern:security-headers',
    hooks: {
      // Runs after @astrojs/vercel's own astro:build:done (the adapter is always
      // the first integration), so config.json already exists here.
      'astro:build:done': ({ logger }) => {
        const file = new URL('../.vercel/output/config.json', import.meta.url);
        const config = JSON.parse(readFileSync(file, 'utf8'));
        config.routes = (config.routes || []).filter((r) => r.src !== ROUTE_SRC || !r.continue);
        config.routes.unshift({ src: ROUTE_SRC, headers: securityHeaders(), continue: true });
        writeFileSync(file, JSON.stringify(config, null, '\t'));
        logger.info('security headers from vercel.json added to .vercel/output/config.json');
      },
    },
  };
}
