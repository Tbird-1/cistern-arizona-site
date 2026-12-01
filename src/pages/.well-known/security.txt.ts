/**
 * RFC 9116 security.txt, built from src/config/site.ts. Until CONTACT_EMAIL is filled in,
 * the Contact line is a comment showing the [contact email] marker, and the gate lists
 * it with the other unfilled facts.
 */
import type { APIRoute } from 'astro';
import { CONTACT_EMAIL, placeholder } from '../../config/site';

export const prerender = true;

export const GET: APIRoute = ({ site }) => {
  const expires = new Date();
  expires.setUTCFullYear(expires.getUTCFullYear() + 1);
  const contact = CONTACT_EMAIL
    ? `Contact: mailto:${CONTACT_EMAIL}`
    : `# Contact: not set yet [${placeholder('CONTACT_EMAIL').marker}]`;
  const lines = [
    contact,
    `Expires: ${expires.toISOString().replace(/\.\d{3}Z$/, 'Z')}`,
    'Preferred-Languages: en',
    `Canonical: ${new URL('/.well-known/security.txt', site)}`,
    `Policy: https://github.com/Tbird-1/cistern-arizona-site/blob/main/SECURITY.md`,
  ];
  return new Response(lines.join('\n') + '\n', { headers: { 'content-type': 'text/plain; charset=utf-8' } });
};
