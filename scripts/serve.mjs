// Local stand-in for Vercel: serves .vercel/output/static and applies the
// redirect, header and 404 rules from .vercel/output/config.json, with gzip.
// Requests Vercel would send to the server function (/api/waitlist/) run the
// same handler module the function uses (src/lib/waitlist.ts, via Node's type
// stripping). For tests only, the request header x-gate-waitlist-mode picks the
// provider's answer without any network call: "offline" (default, no key set),
// "joined" (provider accepts) or "error" (provider fails). The deployed
// function has no such switch.
// Like Vercel, the client IP comes from X-Forwarded-For (else X-Real-IP, else the
// socket), and one in-memory rate limiter serves every request, so the gate gives each
// simulated visitor its own documentation-range address. VERCEL is never set here, so
// http://127.0.0.1:<port> and http://localhost:<port> count as the site's own origin.
// The gate scripts test against this so redirects (e.g. /index -> /index/)
// behave as they will on the preview deploy.
// Security headers (CSP, HSTS, ...) come from vercel.json, the single source, via
// scripts/security-headers.mjs, and are set on every response: pages, assets,
// redirects, 404s and the waitlist function, as on Vercel.
// Usage: node scripts/serve.mjs [port]   (default 4321). Build first.
import { createServer } from 'node:http';
import { readFileSync, statSync, existsSync } from 'node:fs';
import { join, extname, normalize } from 'node:path';
import { gzipSync } from 'node:zlib';
import { handleWaitlist, clientIp, createRateLimiter, MAX_BODY } from '../src/lib/waitlist.ts';
import { securityHeaders } from './security-headers.mjs';

const ROOT = new URL('../.vercel/output/', import.meta.url).pathname;
const STATIC = join(ROOT, 'static');
const { routes } = JSON.parse(readFileSync(join(ROOT, 'config.json'), 'utf8'));
const SECURITY = securityHeaders();

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.xml': 'application/xml',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.avif': 'image/avif',
  '.webp': 'image/webp',
  '.txt': 'text/plain; charset=utf-8',
};
// Lets the gate confirm it is talking to this server, not something else on the port.
const SERVE_ID = process.env.GATE_SERVE_ID || 'cistern-serve';
const COMPRESS = new Set(['.html', '.css', '.js', '.json', '.svg', '.xml', '.txt']);

function fileFor(pathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null; // malformed percent-encoding: treat as not found instead of crashing
  }
  const safe = normalize(decoded).replace(/^(\.\.[/\\])+/, '');
  const p = join(STATIC, safe);
  if (!p.startsWith(STATIC)) return null;
  if (existsSync(p) && statSync(p).isFile()) return p;
  const idx = join(p, 'index.html');
  if (existsSync(idx)) return idx;
  return null;
}

function send(req, res, status, file, extraHeaders) {
  const ext = extname(file);
  let body = readFileSync(file);
  const headers = { 'content-type': TYPES[ext] || 'application/octet-stream', 'x-gate-serve': SERVE_ID, ...extraHeaders };
  if (COMPRESS.has(ext) && /\bgzip\b/.test(req.headers['accept-encoding'] || '')) {
    body = gzipSync(body);
    headers['content-encoding'] = 'gzip';
  }
  headers['content-length'] = body.length;
  res.writeHead(status, headers);
  res.end(body);
}

// Reads at most MAX_BODY bytes, as the function does; null when the body is larger.
function readBody(req) {
  if (Number(req.headers['content-length'] || 0) > MAX_BODY) return Promise.resolve(null);
  return new Promise((resolve) => {
    const chunks = [];
    let size = 0;
    let done = false;
    req.on('data', (c) => {
      if (done) return;
      size += c.length;
      if (size > MAX_BODY) {
        done = true;
        req.pause();
        return resolve(null);
      }
      chunks.push(c);
    });
    req.on('end', () => !done && resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', () => !done && resolve(null));
  });
}

const limiter = createRateLimiter();

async function runFunction(req, res, pathname) {
  if (pathname !== '/api/waitlist/') {
    res.writeHead(404, { 'content-type': 'text/plain', 'x-gate-serve': SERVE_ID });
    return res.end('Not found');
  }
  const mode = String(req.headers['x-gate-waitlist-mode'] || 'offline');
  const env = mode === 'offline' ? {} : { WAITLIST_PROVIDER: 'buttondown', WAITLIST_API_KEY: 'gate-fake-key' }; // gate-secrets: fake-value
  const fakeProvider = async () => (mode === 'joined' ? { status: 201, text: async () => '' } : { status: 500, text: async () => '' });
  const body = req.method === 'POST' ? await readBody(req) : '';
  const h = (n) => req.headers[n];
  const out = await handleWaitlist(
    {
      method: req.method,
      contentType: h('content-type') || '',
      accept: h('accept') || '',
      body: body ?? '',
      bodyTooLarge: body === null,
      origin: h('origin') || '',
      secFetchSite: h('sec-fetch-site') || '',
      clientIp: clientIp(h) || req.socket.remoteAddress || '',
    },
    env,
    { fetch: fakeProvider, limiter },
  );
  if (body === null) out.headers.connection = 'close'; // the rest of the body is never read
  res.writeHead(out.status, { ...out.headers, 'x-gate-serve': SERVE_ID });
  res.end(out.body);
}

const server = createServer((req, res) => {
  for (const [k, v] of Object.entries(SECURITY)) res.setHeader(k, v);
  let url;
  try {
    url = new URL(req.url, 'http://localhost');
  } catch {
    res.writeHead(400, { 'content-type': 'text/plain' });
    return res.end('Bad request');
  }
  const extra = {};
  for (const r of routes) {
    if (r.handle === 'filesystem') {
      const file = fileFor(url.pathname);
      if (file) return send(req, res, 200, file, extra);
      continue;
    }
    if (!r.src) continue;
    const m = url.pathname.match(new RegExp(r.src));
    if (!m) continue;
    if (r.status && r.headers?.Location) {
      res.setHeader('x-gate-serve', SERVE_ID);
      const loc = r.headers.Location.replace(/\$(\d+)/g, (_, n) => m[+n] ?? '') + url.search;
      res.writeHead(r.status, { location: loc });
      return res.end();
    }
    if (r.headers) Object.assign(extra, r.headers);
    if (r.dest === '_render') return void runFunction(req, res, url.pathname);
    if (r.dest) {
      const file = fileFor(r.dest);
      if (file) return send(req, res, r.status || 200, file, extra);
      res.writeHead(r.status || 404, { 'content-type': 'text/plain' });
      return res.end('Not found');
    }
    if (r.continue) continue;
    if (Object.keys(r).length === 1) continue; // bare { src } passthrough (.well-known)
  }
  res.writeHead(404, { 'content-type': 'text/plain' });
  res.end('Not found');
});

const port = Number(process.argv[2] || process.env.PORT || 4321);
server.listen(port, '127.0.0.1', () => console.log(`serving .vercel/output on http://127.0.0.1:${port}`));
