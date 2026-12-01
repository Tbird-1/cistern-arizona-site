/**
 * POST /api/waitlist/ — the only server function on the site (owner decision D1).
 * Runs on Vercel on demand; all logic (and every check) lives in src/lib/waitlist.ts.
 * The trailing slash matters: trailingSlash 'always' 308-redirects the slashless path.
 * This file only adapts the Request: it reads at most MAX_BODY bytes of the body and
 * passes the headers the checks need.
 */
import type { APIRoute } from 'astro';
import { handleWaitlist, readLimited, clientIp, MAX_BODY } from '../../lib/waitlist';

export const prerender = false;

export const ALL: APIRoute = async ({ request }) => {
  const h = request.headers;
  let body = '';
  let bodyTooLarge = false;
  if (request.method === 'POST') {
    const declared = Number(h.get('content-length') || 0);
    if (declared > MAX_BODY) bodyTooLarge = true;
    else {
      const text = await readLimited(request.body, MAX_BODY);
      if (text === null) bodyTooLarge = true;
      else body = text;
    }
  }
  const result = await handleWaitlist(
    {
      method: request.method,
      contentType: h.get('content-type') || '',
      accept: h.get('accept') || '',
      body,
      bodyTooLarge,
      origin: h.get('origin') || '',
      secFetchSite: h.get('sec-fetch-site') || '',
      clientIp: clientIp((n) => h.get(n)),
    },
    {
      WAITLIST_PROVIDER: process.env.WAITLIST_PROVIDER,
      WAITLIST_API_KEY: process.env.WAITLIST_API_KEY,
      SITE_URL: process.env.SITE_URL,
      VERCEL: process.env.VERCEL,
      VERCEL_URL: process.env.VERCEL_URL,
      VERCEL_BRANCH_URL: process.env.VERCEL_BRANCH_URL,
      VERCEL_PROJECT_PRODUCTION_URL: process.env.VERCEL_PROJECT_PRODUCTION_URL,
    },
  );
  return new Response(result.body || null, { status: result.status, headers: result.headers });
};
