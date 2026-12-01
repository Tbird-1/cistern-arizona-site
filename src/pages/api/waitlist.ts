/**
 * POST /api/waitlist/ — the only server function on the site (owner decision D1).
 * Runs on Vercel on demand; all logic lives in src/lib/waitlist.ts.
 * The trailing slash matters: trailingSlash 'always' 308-redirects the slashless path.
 */
import type { APIRoute } from 'astro';
import { handleWaitlist } from '../../lib/waitlist';

export const prerender = false;

export const ALL: APIRoute = async ({ request }) => {
  const result = await handleWaitlist(
    {
      method: request.method,
      contentType: request.headers.get('content-type') || '',
      accept: request.headers.get('accept') || '',
      body: request.method === 'POST' ? await request.text() : '',
    },
    { WAITLIST_PROVIDER: process.env.WAITLIST_PROVIDER, WAITLIST_API_KEY: process.env.WAITLIST_API_KEY },
  );
  return new Response(result.body || null, { status: result.status, headers: result.headers });
};
